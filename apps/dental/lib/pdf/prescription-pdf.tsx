import React from 'react'
import { Document, Font, Page, Text, View, renderToBuffer } from '@react-pdf/renderer'
import type { Patient, Prescription, PrescriptionItem } from '@/lib/types'
import { formatAge, formatDate } from './pdf-dates'
import { splitIntoPieces, splitLongWord, toPdfText } from './pdf-text'
import { styles } from './prescription-styles'

Font.registerHyphenationCallback(splitLongWord)

type Printable<T> = { [Field in keyof T]?: T[Field] | null }

/** Anything may be missing: the paper simply does not mention it */
export type PrintablePrescription = Printable<Omit<Prescription, 'patient' | 'treatment' | 'items'>> & {
  patient?: Printable<Patient> | null
  items?: Array<Printable<PrescriptionItem>>
}

interface PrescriptionPDFProps {
  prescription: PrintablePrescription
  clinicName: string
  clinicAddress?: string | null
  clinicPhone?: string | null
}

/** Goes to the next page unless everything that comes after also fits on this one */
const WITH_THE_REST = 10000

const join = (separator: string, ...values: unknown[]) => values.map(toPdfText).filter(Boolean).join(separator)

const edges = (index: number, total: number) => [
  index > 0 ? styles.continued : {},
  index < total - 1 ? styles.continues : {},
]

interface FieldProps {
  label: string
  value: unknown
}

function PatientField({ label, value }: FieldProps) {
  const text = toPdfText(value)
  return text ? (
    <View style={styles.patientField}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{text}</Text>
    </View>
  ) : null
}

function MedicationDetail({ label, value }: FieldProps) {
  const text = toPdfText(value)
  return text ? (
    <View style={styles.medicationDetail}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{text}</Text>
    </View>
  ) : null
}

type BlockStyle = (typeof styles)[keyof typeof styles]

interface TextBoxProps {
  title: string
  text: string
  look: Record<'box' | 'title' | 'text', BlockStyle>
  style?: BlockStyle
  goesWithSignature?: boolean
}

const PLAIN = { box: styles.diagnosis, title: styles.diagnosisLabel, text: styles.diagnosisText }
const FOR_PHARMACY = { box: styles.pharmacyNotes, title: styles.pharmacyNotesTitle, text: styles.pharmacyNotesText }

function TextBox({ title, text, look, style, goesWithSignature = false }: TextBoxProps) {
  if (!text) return null
  return (
    <>
      {splitIntoPieces(text).map((piece, index, pieces) => (
        <View
          key={index}
          style={[look.box, style ?? {}, ...edges(index, pieces.length)]}
          wrap={false}
          minPresenceAhead={goesWithSignature && index === pieces.length - 1 ? WITH_THE_REST : 0}
        >
          {index === 0 ? <Text style={look.title}>{title}</Text> : null}
          <Text style={look.text}>{piece}</Text>
        </View>
      ))}
    </>
  )
}

interface MedicationProps {
  item: Printable<PrescriptionItem>
  position: number
  goesWithSignature: boolean
}

function Medication({ item, position, goesWithSignature }: MedicationProps) {
  const name = join(' ', item.medication_name, item.medication_strength)
  const pieces = splitIntoPieces(toPdfText(item.instructions))

  return (
    <>
      {pieces.map((instructions, index) => (
        <View
          key={index}
          wrap={false}
          minPresenceAhead={goesWithSignature && index === pieces.length - 1 ? WITH_THE_REST : 0}
        >
          {position === 1 && index === 0 ? (
            <Text style={[styles.sectionTitle, styles.medicationsTitle]}>MEDICAMENTOS</Text>
          ) : null}
          <View style={[styles.medicationItem, ...edges(index, pieces.length)]}>
            {index === 0 ? (
              <>
                <Text style={styles.medicationName}>{`${position}. ${join(' - ', name, item.medication_form)}`}</Text>
                <View style={styles.medicationDetails}>
                  <MedicationDetail label="Dosis" value={item.dosage} />
                  <MedicationDetail label="Frecuencia" value={item.frequency} />
                  <MedicationDetail label="Duración" value={item.duration} />
                  <MedicationDetail label="Cantidad" value={item.quantity} />
                </View>
              </>
            ) : null}
            {instructions ? (
              <View style={[styles.instructions, ...edges(index, pieces.length)]}>
                {index === 0 ? <Text style={styles.instructionsLabel}>Indicaciones</Text> : null}
                <Text style={styles.instructionsText}>{instructions}</Text>
              </View>
            ) : null}
          </View>
        </View>
      ))}
    </>
  )
}

// PDF Document component
export function PrescriptionPDF({
  prescription,
  clinicName,
  clinicAddress,
  clinicPhone,
}: PrescriptionPDFProps) {
  const { patient } = prescription
  const items = prescription.items ?? []
  const isCancelled = prescription.status === 'cancelled'

  const phone = toPdfText(clinicPhone)
  const clinicContact = join('  |  ', clinicAddress, phone && `Tel: ${phone}`)
  const number = toPdfText(prescription.prescription_number)
  const date = formatDate(prescription.prescription_date)
  const validUntil = formatDate(prescription.valid_until)
  const notes = toPdfText(prescription.notes)
  const pharmacyNotes = toPdfText(prescription.pharmacy_notes)
  const license = toPdfText(prescription.prescriber_license)
  const specialty = toPdfText(prescription.prescriber_specialty)
  const patientName = join(' ', patient?.first_name, patient?.last_name)

  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.clinicName}>{toPdfText(clinicName)}</Text>
          {clinicContact ? <Text style={styles.clinicContact}>{clinicContact}</Text> : null}
          <Text style={styles.prescriptionTitle}>RECETA MÉDICA</Text>
          {isCancelled ? <Text style={styles.cancelled}>CANCELADA</Text> : null}
          <View style={[styles.headerRow, clinicContact ? styles.headerRowAfterContact : {}]}>
            <Text style={styles.headerItem}>{number && `No. ${number}`}</Text>
            <Text style={styles.headerItem}>{date && `Fecha: ${date}`}</Text>
          </View>
        </View>

        {/* Patient Information */}
        {patient ? (
          <View style={styles.section} wrap={false}>
            <Text style={styles.sectionTitle}>DATOS DEL PACIENTE</Text>
            <View style={styles.patientInfo}>
              <PatientField label="Nombre" value={patientName} />
              <PatientField label="Edad" value={formatAge(patient.birth_date, prescription.prescription_date)} />
              <PatientField label="Dirección" value={patient.address} />
              <PatientField label="Teléfono" value={patient.phone} />
            </View>
          </View>
        ) : null}

        <TextBox title="DIAGNÓSTICO" text={toPdfText(prescription.diagnosis)} look={PLAIN} />

        {/* Medications. The last one shares the page with the signature. When there is only one and
            there are notes, the notes do, and the medicine stays with the name of the patient */}
        {items.map((item, index) => (
          <Medication
            key={index}
            item={item}
            position={index + 1}
            goesWithSignature={index === items.length - 1 && !(index === 0 && (notes || pharmacyNotes))}
          />
        ))}

        <TextBox title="INDICACIONES ADICIONALES" text={notes} look={PLAIN} goesWithSignature={!pharmacyNotes} />
        <TextBox
          title="NOTAS PARA LA FARMACIA"
          text={pharmacyNotes}
          look={FOR_PHARMACY}
          style={notes ? styles.afterNotes : undefined}
          goesWithSignature
        />

        {/* Footer with signature */}
        <View style={styles.footer} wrap={false}>
          <View style={styles.signature}>
            <Text style={styles.signatureName}>{toPdfText(prescription.prescriber_name)}</Text>
            {license ? <Text style={styles.signatureDetails}>{`Cédula Prof.: ${license}`}</Text> : null}
            {specialty ? <Text style={styles.signatureDetails}>{specialty}</Text> : null}
          </View>
          {validUntil ? <Text style={styles.validity}>{`Esta receta es válida hasta el ${validUntil}`}</Text> : null}
        </View>

        {/* A loose page still says whose it is. A prescription of one page does not need it */}
        <Text
          fixed
          style={styles.pageLine}
          render={({ pageNumber, totalPages }) =>
            totalPages > 1
              ? join('  |  ', number && `Receta No. ${number}`, patientName, `Página ${pageNumber} de ${totalPages}`)
              : ''
          }
        />

        {/* On top of everything, the boxes would hide it */}
        {isCancelled ? (
          <Text fixed style={styles.watermark}>
            CANCELADA
          </Text>
        ) : null}
      </Page>
    </Document>
  )
}

// Function to generate PDF buffer
export async function generatePrescriptionPDF(
  prescription: PrintablePrescription,
  clinicName: string,
  clinicAddress?: string | null,
  clinicPhone?: string | null
): Promise<Buffer> {
  const buffer = await renderToBuffer(
    <PrescriptionPDF
      prescription={prescription}
      clinicName={clinicName}
      clinicAddress={clinicAddress}
      clinicPhone={clinicPhone}
    />
  )
  return Buffer.from(buffer)
}
