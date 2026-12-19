import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export type Restaurant = {
  id: string;
  name: string;
  description?: string | null;
  cover_image_url?: string | null;
  avg_rating: string;
  avg_prep_minutes: number;
  cost_for_two: string;
  delivery_fee: string;
  is_veg_only?: boolean;
  address_line?: string | null;
};

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  return (
    <Link href={`/restaurants/${restaurant.id}`}>
      <Card className="overflow-hidden transition hover:shadow-md">
        <div
          className="h-36 bg-cover bg-center"
          style={{ backgroundImage: `url(${restaurant.cover_image_url || "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=800"})` }}
        />
        <CardContent className="space-y-1 p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold">{restaurant.name}</h3>
            <Badge>{restaurant.avg_rating} ★</Badge>
          </div>
          <p className="line-clamp-2 text-sm text-muted-foreground">{restaurant.description}</p>
          {restaurant.address_line ? <p className="text-xs text-muted-foreground">{restaurant.address_line}</p> : null}
          <p className="text-xs text-muted-foreground">
            {restaurant.avg_prep_minutes} min · ₹{restaurant.cost_for_two} for two · Delivery ₹{restaurant.delivery_fee}
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}
