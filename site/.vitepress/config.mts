import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vitepress'
import { slug, PAGES, headings } from '../../tools/syntax-contents.js'

// GitHub Pages serves this repository at https://<user>.github.io/tmcpp/, so a
// build destined for Pages must set the base path. Local previews keep `/`.
const base = process.env.BASE_PATH || '/'

// The pages come from docs/syntax/*.md, read in place so the site can't drift
// from the docs. tools/syntax-contents.js owns the page list and the anchor
// algorithm, so import both rather than duplicating them.
const syntaxDir = path.join(process.cwd(), 'docs', 'syntax')

// The site's own files (homepage, theme) live in site/, but the pages come
// from docs/syntax/*.md. Point the source directory at the repo root, then
// publish only the homepage and the syntax reference under the URLs we want.
const rewrites: Record<string, string> = {
  'site/index.md': 'index.md',
  'docs/syntax/README.md': 'syntax/README.md',
}
for (const name of PAGES) {
  rewrites[`docs/syntax/${name}.md`] = `syntax/${name}.md`
}

// Sidebar titles come from each page's first heading, so a new or renamed
// page updates the sidebar automatically.
const syntaxSidebarItems = [
  { text: 'Syntax reference', link: '/syntax/README' },
  ...PAGES.map((name) => {
    const md = readFileSync(path.join(syntaxDir, `${name}.md`), 'utf8')
    const title = headings(md).find((h) => h.level === 1)?.text ?? name
    return { text: title, link: `/syntax/${name}` }
  }),
]

// The syntax pages link to example files (`.tmcpp`), source files (`.js`) and
// the `library/std` directory. Those live in the repository, not in the built
// site, so rewrite those relative links to GitHub; `.md` links stay internal.
const REPO = 'https://github.com/IkeaSourPatches/tmcpp'

// The logo kit (design/logo/kit) is the site's public folder, so the favicons and wordmarks are
// served straight from the files the logo was built into, not from copies: /web/favicon.svg,
// /svg/tmcpp-wordmark.svg and so on. See design/logo/kit/GUIDELINES.md for which file goes where.
const logoKit = path.join(process.cwd(), 'design', 'logo', 'kit')

/** Highlight the docs' `js` fences as TMC++ (they all are: the tests compile each one). */
function tmcppFences(md: any): void {
  md.core.ruler.push('tmcpp_fences', (state: any) => {
    for (const token of state.tokens) if (token.type === 'fence' && /^js\b/.test(token.info)) token.info = token.info.replace(/^js/, 'tmcpp')
  })
}

// TMC++ code is highlighted with the VS Code extension's own grammar. The docs fence it as `js`
// (the tests compile every js block), so on the site `js` means TMC++.
const tmcppGrammar = {
  ...JSON.parse(readFileSync(path.join(process.cwd(), 'vscode', 'syntaxes', 'tmcpp.tmLanguage.json'), 'utf8')),
  name: 'tmcpp',
  aliases: ['tmc++'],
}

function githubFileLinks(md: any): void {
  md.core.ruler.push('tmcpp_github_file_links', (state: any) => {
    const sourceDir = state.env?.realPath
      ? path.posix.dirname(state.env.realPath)
      : ''
    const root = process.cwd()
    const walk = (tokens: any[]): void => {
      for (const token of tokens) {
        if (token.type === 'link_open') {
          const href = token.attrGet('href')
          if (href && !/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) {
            const repoRel = path.posix
              .normalize(path.posix.join('/', sourceDir, href))
              .replace(/^\/+/, '')
            if (!repoRel.endsWith('.md')) {
              let kind = 'blob'
              try {
                kind = statSync(path.join(root, ...repoRel.split('/'))).isDirectory()
                  ? 'tree'
                  : 'blob'
              } catch {
                kind = repoRel.includes('.') ? 'blob' : 'tree'
              }
              token.attrSet('href', `${REPO}/${kind}/main/${repoRel}`)
            }
          }
        }
        if (token.children) walk(token.children)
      }
    }
    walk(state.tokens)
  })
}

export default defineConfig({
  base,
  title: 'TMC++',
  description:
    "Desmos graphs as code — a language that compiles to Desmos through DesModder's Text Mode.",
  lang: 'en-US',

  srcDir: '..',
  srcExclude: [
    '**/node_modules/**',
    '**/dist/**',
    '**/cache/**',
    '*.md', // root README, CHANGELOG, CLAUDE, CONTRIBUTING, ...
    'docs/*.md', // docs/syntax.md, docs/release.md, docs/milestones-v1-v2.md
    '.github/**',
    'design/**',
    'release/**',
    'store/**',
    'vendor/**',
    'vscode/**',
    'extension/**',
    'library/**',
    'src/**',
    'examples/**',
    'test/**',
    'tools/**',
  ],
  rewrites,

  head: [
    ['link', { rel: 'icon', href: `${base}web/favicon.ico`, sizes: '48x48' }],
    ['link', { rel: 'icon', href: `${base}web/favicon.svg`, type: 'image/svg+xml' }],
    ['link', { rel: 'apple-touch-icon', href: `${base}web/apple-touch-icon.png` }],
    ['meta', { name: 'theme-color', content: '#1d3557' }],
  ],

  vite: { publicDir: logoKit },

  markdown: {
    anchor: { slugify: slug },
    headers: { slugify: slug },
    config: (md: any) => { githubFileLinks(md); tmcppFences(md) },
    languages: [tmcppGrammar as any],
  },

  themeConfig: {
    // The wordmark already spells the name, so no title text beside it (GUIDELINES: don't retype it).
    logo: { light: '/svg/tmcpp-wordmark.svg', dark: '/svg/tmcpp-wordmark-reversed.svg', alt: 'TMC++' },
    siteTitle: false,
    outline: [2, 3],

    nav: [
      { text: 'Home', link: '/' },
      { text: 'Syntax', link: '/syntax/README' },
      { text: 'GitHub', link: 'https://github.com/IkeaSourPatches/tmcpp' },
    ],

    sidebar: [
      {
        text: 'Syntax reference',
        items: syntaxSidebarItems,
      },
    ],

    search: {
      provider: 'local',
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/IkeaSourPatches/tmcpp' },
    ],

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © TMC++ contributors',
    },
  },
})
