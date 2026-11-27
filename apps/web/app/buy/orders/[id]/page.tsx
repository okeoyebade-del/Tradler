import { Suspense } from "react";
import { OrderDetail } from "@/components/OrderDetail";
import { Skeleton } from "@/components/ui";

export default function Page({ params }: PageProps<"/buy/orders/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <OrderDetail role="buyer" params={params} />
    </Suspense>
  );
}
