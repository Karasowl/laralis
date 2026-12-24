interface CategoryNames {
  id?: string
  parent_id?: string | null
  name?: string | null
  display_name?: string | null
}

/**
 * The texts that lead only to this category. Rows keep the shown name or the key of their category, and an old
 * clinic may have two with the same one. In that case the text belongs to the category that stays in the list.
 */
export function ownNames(category: CategoryNames, visible: CategoryNames[]): string[] {
  const others = visible.filter((row) => row.id !== category.id && !row.parent_id)
  const taken = new Set(others.flatMap((row) => [row.name, row.display_name]))
  return [category.display_name, category.name].filter((name): name is string => Boolean(name) && !taken.has(name))
}
