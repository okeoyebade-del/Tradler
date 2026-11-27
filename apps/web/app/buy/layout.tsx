import { AppShell } from "@/components/AppShell";

export default function Layout({ children }: LayoutProps<"/buy">) {
  return <AppShell role="buyer">{children}</AppShell>;
}
