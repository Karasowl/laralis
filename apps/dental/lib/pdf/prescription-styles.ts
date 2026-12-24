import { StyleSheet } from '@react-pdf/renderer'

export const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 10,
    fontFamily: 'Helvetica',
  },
  header: {
    marginBottom: 20,
    borderBottom: '1 solid #333',
    paddingBottom: 15,
  },
  clinicName: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 5,
    textAlign: 'center',
  },
  clinicContact: {
    fontSize: 9,
    color: '#666',
    textAlign: 'center',
    marginBottom: 3,
  },
  prescriptionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 10,
    color: '#444',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  // The line with the address takes this room, so the medicines start at the same height
  headerRowAfterContact: {
    marginTop: 0,
  },
  headerItem: {
    fontSize: 9,
  },
  section: {
    marginBottom: 15,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: 'bold',
    marginBottom: 8,
    color: '#333',
    borderBottom: '1 solid #eee',
    paddingBottom: 3,
  },
  patientInfo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  patientField: {
    width: '50%',
    marginBottom: 5,
    paddingRight: 10,
  },
  label: {
    fontSize: 8,
    color: '#666',
    marginBottom: 2,
  },
  value: {
    fontSize: 10,
  },
  diagnosis: {
    padding: 10,
    backgroundColor: '#f9f9f9',
    borderRadius: 4,
    marginBottom: 15,
  },
  diagnosisLabel: {
    fontSize: 8,
    color: '#666',
    marginBottom: 3,
  },
  diagnosisText: {
    fontSize: 10,
  },
  // A long text goes in several boxes in a row. Without the edges in between they look like one
  continues: {
    marginBottom: 0,
    paddingBottom: 0,
    borderBottomWidth: 0,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  continued: {
    marginTop: 0,
    paddingTop: 0,
    borderTopWidth: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  medicationsTitle: {
    marginBottom: 18,
  },
  medicationItem: {
    marginBottom: 12,
    padding: 10,
    backgroundColor: '#f5f5f5',
    borderRadius: 4,
    borderLeft: '3 solid #4a90d9',
  },
  medicationName: {
    fontSize: 11,
    fontWeight: 'bold',
    marginBottom: 5,
  },
  medicationDetails: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  medicationDetail: {
    marginRight: 15,
    marginBottom: 3,
  },
  detailLabel: {
    fontSize: 8,
    color: '#666',
  },
  detailValue: {
    fontSize: 9,
  },
  instructions: {
    marginTop: 5,
    padding: 5,
    backgroundColor: '#fff',
    borderRadius: 2,
  },
  instructionsLabel: {
    fontSize: 8,
    color: '#666',
    marginBottom: 2,
  },
  instructionsText: {
    fontSize: 9,
    fontStyle: 'italic',
  },
  pharmacyNotes: {
    marginTop: 30,
    marginBottom: 12,
    padding: 10,
    backgroundColor: '#fffbeb',
    borderRadius: 4,
    border: '1 solid #fcd34d',
  },
  afterNotes: {
    marginTop: 0,
  },
  pharmacyNotesTitle: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#92400e',
    marginBottom: 5,
  },
  pharmacyNotesText: {
    fontSize: 9,
    color: '#78350f',
  },
  // Goes down to the end of the last page and never over what is written above
  footer: {
    marginTop: 'auto',
  },
  // The least it leaves below the medicines, so that three of them and the signature fit on one sheet
  signature: {
    marginTop: 3,
    borderTop: '1 solid #333',
    paddingTop: 10,
    width: 200,
    marginLeft: 'auto',
    marginRight: 'auto',
    textAlign: 'center',
  },
  signatureName: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  signatureDetails: {
    fontSize: 8,
    color: '#666',
  },
  validity: {
    marginTop: 15,
    textAlign: 'center',
    fontSize: 8,
    color: '#666',
  },
  pageLine: {
    position: 'absolute',
    bottom: 20,
    left: 40,
    right: 40,
    fontSize: 8,
    color: '#666',
    textAlign: 'center',
  },
  cancelled: {
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 6,
    color: '#b91c1c',
  },
  watermark: {
    position: 'absolute',
    top: 300,
    left: 100,
    fontSize: 60,
    color: '#b91c1c',
    transform: 'rotate(-45deg)',
    opacity: 0.35,
  },
})
