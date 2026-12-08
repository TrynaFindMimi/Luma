import type { Metadata } from "next";
import CustomerCardPage from "@/components/customer-card-page";

export const metadata: Metadata = {
  title: "Mi tarjeta de fidelidad · Luma",
  robots: { index: false, follow: false },
  referrer: "no-referrer"
};

export default function CardPage() {
  return <CustomerCardPage />;
}
