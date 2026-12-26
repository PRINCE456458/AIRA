#!/bin/sh
# Run in the project root after installing dependencies in a separate directory.
set -eu
modules="${1:?Pass node_modules path}"
dest=public/static/aira-math-code.js
{
  printf '/*! KaTeX 0.19.2\n'
  cat "$modules/katex/LICENSE"
  printf '\n highlight.js 11.13.0\n'
  cat "$modules/highlight.js/LICENSE"
  printf '\n */\n'
  (
    cd "$modules/.."
    {
      echo 'import hl from "highlight.js/lib/core";import katex from "katex";'
      for lang in javascript typescript python cpp java c css xml sql bash json;do
        echo "import lang$lang from 'highlight.js/lib/languages/$lang';hl.registerLanguage('$lang',lang$lang);"
      done
      echo 'window.airaRenderLib={hl,katex};'
    } | node_modules/.bin/esbuild --bundle --minify --legal-comments=none
  )
} > "$dest"
