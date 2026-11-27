import { Suspense } from "react";
import { OrderDetail } from "@/components/OrderDetail";
import { Skeleton } from "@/components/ui";

export default function Page({ params }: PageProps<"/supply/orders/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <OrderDetail role="supplier" params={params} />
    </Suspense>
  );
}
