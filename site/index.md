---
layout: home

hero:
  text: Desmos graphs as code.
  tagline: A language that compiles to Desmos through DesModder's Text Mode — components, loops, macros, lambdas, libraries and readable maths.
  image:
    src: /svg/tmcpp-icon.svg
    alt: The TMC++ logo, a cosine wave forming the m on a Desmos grid
  actions:
    - theme: brand
      text: Install for Chrome
      link: https://chromewebstore.google.com/detail/nhnlifghhhlmngmkmcgmhedacocnfhkn
    - theme: alt
      text: VS Code extension
      link: https://marketplace.visualstudio.com/items?itemName=IkeaSourPatches.tmcpp
    - theme: alt
      text: Syntax reference
      link: /syntax/README

features:
  - title: Syntax reference
    details: One short page per topic — lines and math, styles, components, macros, libraries and errors.
    link: /syntax/README
  - title: Chrome extension
    details: Compile TMC++ live inside desmos.com, with hover docs, completion and live editing.
    link: https://chromewebstore.google.com/detail/nhnlifghhhlmngmkmcgmhedacocnfhkn
  - title: VS Code
    details: Syntax highlighting, errors as you type, and a live link to your Desmos tab.
    link: https://marketplace.visualstudio.com/items?itemName=IkeaSourPatches.tmcpp
---

<HeroDemo>

```tmcpp
// examples/solar-system.tmcpp — the Sun's corona
folder "Solar corona" {
  G_a(x, y) = arctan(y - G_y, x - G_x)
  G_w(x, y) = 1 + 0.035 sin(9 G_a(x, y) + 0.7) + 0.065 cos(3 G_a(x, y) - 0.9)
  sqrt((x - G_x)^2 + (y - G_y)^2) < G_r * [3.4, 3.21 ... 1.12] * G_w(x, y) #d95726 fill 0.028
  sqrt((x - G_x)^2 + (y - G_y)^2) < G_r * [2.22, 2.12 ... 1.02] * G_w(x, y) #f18532 fill 0.058
  sqrt((x - G_x)^2 + (y - G_y)^2) < G_r * [1.35, 1.31 ... 0.99] * G_w(x, y) #ffa850 fill 0.09
}
```

</HeroDemo>
