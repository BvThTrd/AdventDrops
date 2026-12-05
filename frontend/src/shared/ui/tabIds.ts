/** Element ids that tie a tab to its panel, so a page can also reach a tab by id. */
export const tabId = (id: string, value: string) => `${id}-tab-${value}`
export const panelId = (id: string, value: string) => `${id}-panel-${value}`
