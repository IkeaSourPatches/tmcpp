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

  markdown: {
    anchor: { slugify: slug },
    headers: { slugify: slug },
    config: githubFileLinks,
  },

  themeConfig: {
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
