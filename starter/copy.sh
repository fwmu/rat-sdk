#!/bin/sh
# Copies the template into the npm package. Run it before you publish that.
cd "$(dirname "$0")"
rm -rf npm/template
cp -R template npm/template
