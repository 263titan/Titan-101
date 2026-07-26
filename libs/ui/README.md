# Titan Design System (`libs/ui`)

> Shared React component library and design tokens for all Titan desktop and web applications.

## Overview

The Titan Design System (`libs/ui`) is the single source of truth for Titan's visual language. Every Titan app — Launcher, PlotSync, PrintSync, FontSync, Production Manager — imports components, tokens, and icons from this library to guarantee a consistent, professional look and feel.

## Contents

### Design Tokens

```ts
// Color palette, typography scale, spacing, border radii, shadows
import { colors, typography, spacing, radius } from '@titan/ui/tokens';
```

### Components

| Category | Components |
|---|---|
| Layout | `AppShell`, `Sidebar`, `Toolbar`, `SplitPane`, `Panel` |
| Navigation | `TabBar`, `Breadcrumb`, `ContextMenu`, `CommandPalette` |
| Inputs | `Button`, `IconButton`, `TextInput`, `Select`, `Checkbox`, `Toggle`, `Slider` |
| Feedback | `Toast`, `Alert`, `Badge`, `Progress`, `Spinner`, `Skeleton` |
| Overlay | `Modal`, `Dialog`, `Drawer`, `Tooltip`, `Popover` |
| Data Display | `Table`, `DataGrid`, `Card`, `Stat`, `Tag`, `Avatar` |
| Colour | `ColorSwatch`, `PaletteEditor`, `ProfilePicker` |
| Job Queue | `JobCard`, `QueueList`, `StatusDot`, `JobProgress` |

### Icons

```ts
import { IconPrint, IconCut, IconCloud, IconDevice } from '@titan/ui/icons';
```

## Usage

```tsx
import { Button, Panel, Toast } from '@titan/ui';

export function MyComponent() {
  return (
    <Panel title="Print Queue">
      <Button variant="primary" onClick={handlePrint}>
        Send to Printer
      </Button>
    </Panel>
  );
}
```

## Development

```bash
# Start Storybook for component development
pnpm nx storybook libs-ui

# Build the library
pnpm run build

# Run unit tests
pnpm run test -- --testPathPatterns=libs\ui
```

## Theming

The design system supports light and dark modes via CSS custom properties:

```ts
import { ThemeProvider } from '@titan/ui';

<ThemeProvider theme="dark">
  <App />
</ThemeProvider>
```
