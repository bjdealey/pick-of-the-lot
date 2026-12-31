# Pick of the Lot

Browser extension that ranks used cars on sytner.co.uk by must-have options, mileage for age, and price for spec

A browser extension for Chrome and Edge. Built with the [factory](https://github.com/bjdealey/factory) Claude Code plugin.

## Install

Each version is a zip on the [Releases page](https://github.com/bjdealey/pick-of-the-lot/releases). Its notes say how to install it and how to
update. Browsers don't update it by themselves.

## Develop

```
pnpm install
pnpm factory:check
pnpm build
```

Then open `chrome://extensions` (in Edge, `edge://extensions`), turn on Developer mode, choose "Load unpacked" and pick
`apps/extension/dist`. After another build, choose Reload there. Use a browser profile of its own for this: a build from here has the same ID as
the released extension, so in one profile they would share their settings.

What the extension may reach is in `.factory/product.json`: the sites it runs on and the browser permissions it has. The build
writes them into its manifest.
