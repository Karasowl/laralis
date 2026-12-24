/**
 * How a tab says which clinic a request is for.
 *
 * The clinicId cookie is shared by all the tabs and has the clinic of the one in use. A request of another
 * tab names its own here, and the server treats it as any other clinic named by a request.
 */
export const TAB_CLINIC_HEADER = 'x-clinic-id'
