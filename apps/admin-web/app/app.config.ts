export default defineAppConfig({
  ui: {
    colors: {
      primary: 'green',
      secondary: 'orange',
      success: 'green',
      info: 'blue',
      warning: 'orange',
      error: 'red',
      neutral: 'zinc',
    },
    /*
     * Nuxt UI defaults an alert to the solid variant. Eighty-eight call sites
     * asked for `subtle` and seventy-two took the default, so the same warning
     * rendered as a soft tint on one page and a full brown panel on the next.
     * The house look is the tint; it is declared once here instead of being
     * repeated as a prop.
     */
    alert: {
      defaultVariants: {
        variant: 'subtle',
      },
    },
  },
})
