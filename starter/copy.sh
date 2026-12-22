#!/bin/sh
# Copies the template into both packages. Run it before you publish them.
cd "$(dirname "$0")"
rm -rf npm/template pip/rat_sdk/template
cp -R template npm/template
cp -R template pip/rat_sdk/template
