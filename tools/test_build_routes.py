import html
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from xml.etree import ElementTree

import build_routes as builder


class BuildRoutesTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.enterContext(patch.object(builder, "ROOT", self.root))
        self.routes = {
            "/": dict(title="首頁", desc="首頁簡介", heading="首頁主題", intro="首頁正文"),
            "/draw/": dict(title='抽牌 "</script>"', desc="抽牌 & 說明", heading="進入 <抽牌>", intro="牌面 & 解析"),
        }
        self.source = self.root / "index.html"
        self.generated = self.root / "draw/index.html"
        self.manifest = self.root / "tools/generated.txt"
        self.sitemap = self.root / "sitemap.xml"
        self.moonlight = self.write(
            "moonlight/index.html",
            f'<link rel="canonical" href="{builder.SITE}/moonlight/"><a href="../">首頁</a>'
            + "".join(f'<a href="{slug}/">文章</a>' for slug in builder.ARTICLE_SLUGS),
        )
        self.articles = [
            self.write(
                f"moonlight/{slug}/index.html",
                f'<link rel="canonical" href="{builder.SITE}/moonlight/{slug}/"><a href="../">月光寶盒</a>',
            )
            for slug in builder.ARTICLE_SLUGS
        ]
        self.set_source()

    def set_source(self, navigation='<a href="draw/">抽牌</a>', artwork=""):
        home = self.routes["/"]
        meta = json.dumps(self.routes, ensure_ascii=False).replace("<", r"\u003c")
        self.source.write_text(
            f"""<!DOCTYPE html>
<html><head>
<base href="/sacred-tarot/">
<title>{home['title']}</title>
<meta name="description" content="{home['desc']}">
<link rel="canonical" href="{builder.SITE}/">
<meta property="og:title" content="{home['title']}">
<meta property="og:description" content="{home['desc']}">
<meta property="og:url" content="{builder.SITE}/">
<script type="application/ld+json">
{{"@type":"WebPage","@id":"{builder.SITE}/#page","about":{{"name":"首頁"}}}}
</script>
<script type="application/ld+json">{{"@type":"FAQPage"}}</script>
<script type="application/json" id="route-meta">{meta}</script>
</head><body>
<h1 id="route-heading">{home['heading']}</h1>
<p id="route-intro">{home['intro']}</p>
<p id="route-reading" hidden>延伸閱讀：<a></a></p>
<nav id="route-nav" aria-label="神聖抽牌頁面" hidden></nav>
{navigation}
<a href="moonlight/">月光寶盒</a>
{artwork}
</body></html>
""",
            encoding="utf-8",
        )

    def write(self, relative, content):
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        return path

    def test_generation_check_and_idempotence(self):
        with self.assertRaisesRegex(builder.BuildError, "draw/index.html"):
            builder.build(check=True)
        self.assertFalse(self.generated.exists())

        manual = {path: path.read_bytes() for path in (self.source, self.moonlight, *self.articles)}
        builder.build(check=False)
        builder.build(check=True)
        text = self.generated.read_text(encoding="utf-8")
        meta = self.routes["/draw/"]
        self.assertIn(f'<h1 id="route-heading">{html.escape(meta["heading"])}</h1>', text)
        self.assertIn(f'<p id="route-intro">{html.escape(meta["intro"])}</p>', text)
        self.assertIn('<a href="moonlight/">月光寶盒</a>', text)
        self.assertIn('<nav id="route-nav" aria-label="神聖抽牌頁面">', text)
        self.assertIn('id="route-reading" hidden', text)
        schemas = [json.loads(payload) for payload in builder.JSON_LD.findall(text)]
        self.assertEqual(schemas, [{
            "@type": "WebPage", "@id": builder.SITE + "/draw/#page", "about": {"name": "首頁"},
            "url": builder.SITE + "/draw/", "name": meta["title"], "description": meta["desc"],
        }])

        xml = ElementTree.parse(self.sitemap)
        self.assertEqual([node.text for node in xml.findall(".//{*}loc")], [
            builder.SITE + "/", builder.SITE + "/draw/", builder.SITE + "/moonlight/",
        ] + [builder.SITE + f"/moonlight/{slug}/" for slug in builder.ARTICLE_SLUGS])
        self.assertEqual(xml.findall(".//{*}lastmod"), [])
        artifacts = (self.generated, self.manifest, self.sitemap)
        before = {path: (path.read_bytes(), path.stat().st_mtime_ns) for path in artifacts}
        builder.build(check=False)
        self.assertEqual(before, {path: (path.read_bytes(), path.stat().st_mtime_ns) for path in artifacts})
        self.assertEqual(manual, {path: path.read_bytes() for path in manual})

        self.generated.write_text(text + "<!-- drift -->", encoding="utf-8")
        with self.assertRaisesRegex(builder.BuildError, "draw/index.html"):
            builder.build(check=True)
        self.assertTrue(self.generated.read_text(encoding="utf-8").endswith("<!-- drift -->"))

    def test_generates_route_specific_article_link(self):
        slug = builder.ARTICLE_SLUGS[0]
        self.routes["/draw/"].update(article=slug, articleLabel="塔羅 <入門> & 教學")
        self.set_source()
        builder.build(check=False)
        self.assertIn(
            f'<p id="route-reading">延伸閱讀：<a href="./moonlight/{slug}/">塔羅 &lt;入門&gt; &amp; 教學</a></p>',
            self.generated.read_text(encoding="utf-8"),
        )
        self.assertIn('id="route-reading" hidden', self.source.read_text(encoding="utf-8"))

        self.routes["/draw/"]["article"] = "missing"
        self.set_source()
        with self.assertRaisesRegex(builder.BuildError, "有效的延伸閱讀"):
            builder.build(check=False)

    def test_only_manifest_owned_stale_page_is_removed(self):
        builder.build(check=False)
        self.routes.pop("/draw/")
        self.set_source(navigation="")
        manual = self.write("manual/index.html", "<h1>手寫頁</h1>")

        for bad in ("../../index.html", "moonlight/index.html", "manual/index.html"):
            with self.subTest(bad=bad):
                self.manifest.write_text(f"draw/index.html\n{bad}\n", encoding="utf-8")
                with self.assertRaises(builder.BuildError):
                    builder.build(check=False)
                self.assertTrue(self.generated.exists())
                self.assertTrue(self.moonlight.exists())
                self.assertTrue(manual.exists())

        self.manifest.write_text("draw/index.html\n", encoding="utf-8")
        builder.build(check=False)
        builder.build(check=True)
        self.assertFalse(self.generated.exists())
        self.assertTrue(manual.exists())

    def test_rejects_unsafe_route_and_unowned_target(self):
        self.routes["/../escape/"] = self.routes["/draw/"]
        self.set_source()
        with self.assertRaisesRegex(builder.BuildError, "不安全"):
            builder.build(check=False)
        self.routes.pop("/../escape/")
        self.set_source()
        unowned = self.write("draw/index.html", "<h1>手寫抽牌頁</h1>")
        with self.assertRaisesRegex(builder.BuildError, "無法確認"):
            builder.build(check=False)
        self.assertEqual(unowned.read_text(encoding="utf-8"), "<h1>手寫抽牌頁</h1>")

    def test_rejects_symlink_route_target(self):
        manual = self.write("manual/index.html", "<h1>手寫頁</h1>")
        try:
            (self.root / "draw").symlink_to(manual.parent, target_is_directory=True)
        except OSError:
            self.skipTest("此系統不允許建立測試用目錄連結")
        with self.assertRaisesRegex(builder.BuildError, "不能使用連結"):
            builder.build(check=False)
        self.assertEqual(manual.read_text(encoding="utf-8"), "<h1>手寫頁</h1>")

    def test_checks_canonical_unique_intro_and_native_navigation(self):
        self.set_source(navigation='<template><a href="draw/">抽牌</a></template>')
        with self.assertRaisesRegex(builder.BuildError, "連不到.*draw"):
            builder.build(check=False)
        self.set_source(artwork='<img src="{{ card.img }}">')
        with self.assertRaisesRegex(builder.BuildError, "圖片 src"):
            builder.build(check=False)
        heading = self.routes["/draw/"]["heading"]
        self.routes["/draw/"]["heading"] = self.routes["/"]["heading"]
        self.set_source()
        with self.assertRaisesRegex(builder.BuildError, "heading.*重複"):
            builder.build(check=False)
        self.routes["/draw/"]["heading"] = heading
        self.set_source()
        self.moonlight.write_text('<link rel="canonical" href="/moonlight/">', encoding="utf-8")
        with self.assertRaisesRegex(builder.BuildError, "moonlight.*canonical"):
            builder.build(check=False)
        self.assertFalse(self.generated.exists())

    def test_articles_must_be_reachable_from_the_moonlight_page(self):
        self.moonlight.write_text(
            f'<link rel="canonical" href="{builder.SITE}/moonlight/"><a href="../">首頁</a>'
            + "".join(f'<a href="{slug}/">文章</a>' for slug in builder.ARTICLE_SLUGS[:-1]),
            encoding="utf-8",
        )
        with self.assertRaisesRegex(builder.BuildError, "連不到.*" + builder.ARTICLE_SLUGS[-1]):
            builder.build(check=False)
        self.assertFalse(self.generated.exists())
