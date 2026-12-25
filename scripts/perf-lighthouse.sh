#!/usr/bin/env bash
# Lighthouse Performance score (desktop preset) for each main page on the measurement stack.
# Usage: bash scripts/perf-lighthouse.sh <label>   (needs scripts/perf-serve.mjs running)
set -u
label=${1:-run}
CHROME_PATH=$(ls -d "$LOCALAPPDATA"/ms-playwright/chromium-*/chrome-win*/chrome.exe 2>/dev/null | tail -1)
export CHROME_PATH
mkdir -p perf-results
for p in "/" "/nutrition" "/nutrition?tab=list" "/habits" "/health" "/calendar"; do
  for preset in desktop mobile; do
    flags="--preset=desktop"; [ "$preset" = mobile ] && flags="--form-factor=mobile"
    npx -y lighthouse@12 "http://localhost:5176$p" --only-categories=performance $flags --quiet --chrome-flags="--headless=new" --output=json --output-path="perf-results/lh.json" >/dev/null 2>&1
    score=$(node -e "const r=require('./perf-results/lh.json');const a=r.audits;console.log(Math.round(r.categories.performance.score*100)+' (LCP '+a['largest-contentful-paint'].displayValue+', TBT '+a['total-blocking-time'].displayValue+', CLS '+a['cumulative-layout-shift'].displayValue+')')" 2>/dev/null)
    echo "$label | $p | $preset | ${score:-failed}" | tee -a "perf-results/lighthouse-$label.txt"
  done
done
rm -f perf-results/lh.json
