import { AppShell } from "@/components/AppShell";

export default function Layout({ children }: LayoutProps<"/supply">) {
  return <AppShell role="supplier">{children}</AppShell>;
}
