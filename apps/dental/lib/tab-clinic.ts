/**
 * How a tab says which clinic a request is for.
 *
 * The clinicId cookie is shared by all the tabs, and any of them can change it. Each request names here the
 * clinic of its tab, and the server treats it as any other clinic named by a request.
 */
export const TAB_CLINIC_HEADER = 'x-clinic-id'
