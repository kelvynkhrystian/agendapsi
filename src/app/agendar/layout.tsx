import { isPatientPortalEnabled } from "@/lib/patient-portal";
import { WhatsAppBooking } from "@/components/booking/whatsapp-booking";

export default async function BookingLayout({ children }: { children: React.ReactNode }) {
  return await isPatientPortalEnabled() ? children : <WhatsAppBooking />;
}
