/**
 * @see https://theme-plume.vuejs.press/config/navigation/ 查看文档了解配置详情
 *
 * Navbar 配置文件，它在 `.vuepress/plume.config.js` 中被导入。
 */

import { defineNavbarConfig } from "vuepress-theme-plume";

export const zhNavbar = defineNavbarConfig([
  { text: "首页", link: "/" },
  { text: "博客", link: "https://www.yux-bao.icu/blog/" },
  // { text: '博客', link: '/blog/' },
  // { text: '标签', link: '/blog/tags/' },
  // { text: '归档', link: '/blog/archives/' },
  {
    text: "笔记",
    items: [
      { text: "学习笔记", link: "/learn-notes/intro.md" },
      { text: "Java", link: "/java/" },
      { text: "Golang", link: "/golang/" },
      { text: "前端", link: "/frontend/" },
      { text: "CS知识", link: "/cs/" },
      { text: "算法", link: "/algorithm/" },
    ],
  },
]);

// export const enNavbar = defineNavbarConfig([
//   { text: "Home", link: "/en/" },
//   { text: "Blog", link: "/en/blog/" },
//   { text: "Tags", link: "/en/blog/tags/" },
//   { text: "Archives", link: "/en/blog/archives/" },
//   {
//     text: "Notes",
//     items: [{ text: "Demo", link: "/en/demo/README.md" }],
//   },
// ]);
