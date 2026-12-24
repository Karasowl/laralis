import { redirect } from 'next/navigation'
import { BookingConfirmation } from '../../components/BookingConfirmation'

interface BookingConfirmationPageProps {
  params: { slug: string }
  searchParams: { id?: string | string[] }
}

export default function BookingConfirmationPage({ params, searchParams }: BookingConfirmationPageProps) {
  const { id } = searchParams
  // Without a request there is nothing to confirm
  if (typeof id !== 'string' || !id) redirect(`/book/${params.slug}`)

  return <BookingConfirmation slug={params.slug} bookingId={id} />
}
