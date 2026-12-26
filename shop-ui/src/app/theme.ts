import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

// The shop's colours, all of them: PrimeNG's components and src/styles/tokens.scss both take them from here.
// Cool greys, one blue-teal for actions and links; green, amber and red say that something went well, waits or failed.

const grey = {
  0: '#ffffff', 50: '#f4f6f7', 100: '#eaeef0', 200: '#dce2e5', 300: '#c3ccd1', 400: '#9aa6b0', 500: '#56616b',
  600: '#46515a', 700: '#2b343b', 800: '#1f262c', 900: '#171c21', 950: '#0f1317'
};
const teal = {
  50: '#eef7f9', 100: '#d5eaef', 200: '#aed6df', 300: '#8fd0de', 400: '#5fbccf', 500: '#1f8ba3', 600: '#12788f',
  700: '#0b6478', 800: '#0a5162', 900: '#0b4250', 950: '#0b1a1f'
};
const green = {
  50: '#e4f3eb', 100: '#cfe9db', 200: '#a5d6be', 300: '#7fcfab', 400: '#5cc797', 500: '#187a52', 600: '#146c47',
  700: '#105639', 800: '#0d452e', 900: '#0b3725', 950: '#0f2a20'
};
const red = {
  50: '#fbe9e7', 100: '#f6d5d2', 200: '#efb3ad', 300: '#f3a097', 400: '#f08a80', 500: '#b8352e', 600: '#a92e28',
  700: '#8f2520', 800: '#741f1b', 900: '#5c1a17', 950: '#3c1f1d'
};

// text and its background; mark is the fill of a chart, picked so that the three stay apart for a colour-blind reader
const status = {
  light: {
    good: { color: green[600], background: green[50], mark: '#38a375' },
    warn: { color: '#7d4f00', background: '#fbf0d9', mark: '#b97f12' },
    bad: { color: red[600], background: red[50], mark: '#b52f29' }
  },
  dark: {
    good: { color: green[400], background: '#16332a', mark: '#4db388' },
    warn: { color: '#e0b050', background: '#372b12', mark: '#c9932a' },
    bad: { color: red[400], background: red[950], mark: '#c94a43' }
  }
};

const tag = {
  success: { background: '{status.good.background}', color: '{status.good.color}' },
  warn: { background: '{status.warn.background}', color: '{status.warn.color}' },
  danger: { background: '{status.bad.background}', color: '{status.bad.color}' }
};

export const ShopPreset = definePreset(Aura, {
  primitive: { green, red },
  semantic: {
    primary: teal,
    focusRing: { width: '2px', style: 'solid', color: '{primary.color}', offset: '2px' },
    overlay: { modal: { borderRadius: '{border.radius.md}' } },
    colorScheme: {
      light: {
        surface: grey,
        primary: { color: '{primary.700}', hoverColor: '{primary.800}', activeColor: '{primary.900}' },
        // 3:1 against the panel, so that a field can be seen without its text
        formField: { borderColor: '#7d8891', hoverBorderColor: '{surface.500}' },
        text: { color: '{surface.950}', hoverColor: '{surface.950}' },
        status: status.light
      },
      dark: {
        surface: grey,
        primary: { color: '{primary.400}', contrastColor: '{primary.950}', hoverColor: '{primary.300}', activeColor: '{primary.200}' },
        formField: { borderColor: '#6b7883', hoverBorderColor: '{surface.400}' },
        text: { color: '#e6eaed', hoverColor: '{surface.0}' },
        content: { borderColor: '{surface.700}' },
        status: status.dark
      }
    }
  },
  components: {
    tag: { root: { fontWeight: '600' }, colorScheme: { light: tag, dark: tag } }
  }
});
