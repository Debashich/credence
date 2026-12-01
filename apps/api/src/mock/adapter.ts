// MOCK. Not connected to any government system. The input shape is invented.
import { z } from 'zod';
import { CertificateFields } from '@credence/shared';

export const MockApplication = z.object({
  applicationNo: z.string(),
  applicant: z.object({ name: z.string(), guardian: z.string() }).strict(),
  residence: z.object({ line: z.string(), district: z.string() }).strict(),
  receivedOn: z.string(),
}).strict();

export function toFields(input: unknown) {
  const application = MockApplication.parse(input);
  return CertificateFields.parse({
    kind: 'domicile',
    certificateNo: `MOCK-${application.applicationNo}`,
    holderName: application.applicant.name,
    guardianName: application.applicant.guardian,
    address: `${application.residence.line}, ${application.residence.district}`,
    particular: application.residence.district,
    issueDate: application.receivedOn,
  });
}