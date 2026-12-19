import { categories, isPreset, tools, toolsInCategory } from "./tools";

export const navCategories = categories.map((category) => ({
  id: category.id,
  title: category.title,
  short: category.short,
  blurb: category.blurb,
  tools: toolsInCategory(category.id)
    .filter((tool) => !isPreset(tool.slug))
    .map(({ slug, title, summary }) => ({ slug, title, summary }))
}));

export const searchEntries = tools.map(({ slug, title, summary }) => ({ slug, title, summary }));
