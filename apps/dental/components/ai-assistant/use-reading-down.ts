import { useEffect, useState } from 'react'

/** Smaller moves are the finger resting on the screen */
const ENOUGH = 24
const NEAR_AN_END = 80

/** Whether the person is going down the page to read it. Going up a little, or getting to an end, ends it */
export function useReadingDown(): boolean {
  const [isReadingDown, setIsReadingDown] = useState(false)

  useEffect(() => {
    let last = window.scrollY
    const follow = () => {
      const now = window.scrollY
      const isAtAnEnd = now < NEAR_AN_END || now + window.innerHeight > document.documentElement.scrollHeight - NEAR_AN_END
      if (isAtAnEnd) setIsReadingDown(false)
      else if (Math.abs(now - last) >= ENOUGH) setIsReadingDown(now > last)
      else return
      last = now
    }
    window.addEventListener('scroll', follow, { passive: true })
    return () => window.removeEventListener('scroll', follow)
  }, [])

  return isReadingDown
}
