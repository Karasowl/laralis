/**
 * On a touch screen the small controls keep their look and answer in an area of at least 44 by 44.
 * The area goes behind what the control has inside, which may answer on its own.
 */
export const touchArea =
  "relative isolate touch:after:-z-10 touch:after:absolute touch:after:left-1/2 touch:after:top-1/2 touch:after:h-full touch:after:min-h-11 touch:after:w-full touch:after:min-w-11 touch:after:-translate-x-1/2 touch:after:-translate-y-1/2 touch:after:content-['']"
