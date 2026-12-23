import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Banner, Button, Card, Loading, Screen } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FALLBACK_COVER, clockTime, rupees } from '@/lib/format';
import { useToast } from '@/lib/toast';
import type { Food, FoodChoice, RestaurantDetail } from '@/lib/types';
import { useRemote } from '@/lib/use-remote';

export default function RestaurantDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const [pendingReplace, setPendingReplace] = useState<Food | null>(null);
  const [choice, setChoice] = useState<Record<string, FoodChoice>>({});
  const load = useCallback(() => api<RestaurantDetail>(`/restaurants/${id}`), [id]);
  const { data: detail, error } = useRemote(load);

  function current(food: Food): FoodChoice {
    return choice[food.id] || { quantity: 1, variant_id: food.variants[0]?.id, addon_ids: [], note: '' };
  }

  async function add(food: Food, replace = false) {
    if (!user) {
      router.push('/login');
      return;
    }
    const selected = current(food);
    try {
      await api('/cart/items', {
        method: 'POST',
        body: JSON.stringify({
          food_item_id: food.id,
          quantity: selected.quantity,
          variant_id: selected.variant_id,
          addon_ids: selected.addon_ids,
          special_instructions: selected.note || null,
          replace_cart: replace,
        }),
      });
      setPendingReplace(null);
      toast.show(replace ? 'Cart replaced' : 'Added to cart');
    } catch (err) {
      const message = (err as Error).message;
      if (message.includes('CART_RESTAURANT_MISMATCH') || message.includes('another restaurant')) {
        setPendingReplace(food);
        toast.show('Your cart has items from another restaurant. Clear the cart to add this item.');
      } else {
        toast.show(message);
      }
    }
  }

  async function favourite() {
    if (!user) return router.push('/login');
    await api(`/wishlist?restaurant_id=${id}`, { method: 'POST' });
    toast.show('Saved to favourites');
  }

  async function favouriteDish(foodId: string) {
    if (!user) return router.push('/login');
    await api(`/wishlist?food_item_id=${foodId}`, { method: 'POST' });
    toast.show('Dish saved to favourites');
  }

  const restaurant = detail?.restaurant;
  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <Banner tone="error">{error}</Banner> : null}
        {!detail && !error ? <Loading /> : null}
        {pendingReplace ? (
          <Card>
            <Text>Your cart can contain items from only one restaurant. Clear the current cart to add {pendingReplace.name}?</Text>
            <Button title="Replace cart" onPress={() => add(pendingReplace, true)} />
            <Button title="Keep current cart" variant="outline" onPress={() => setPendingReplace(null)} />
          </Card>
        ) : null}
        {restaurant ? (
          <View style={styles.hero}>
            <Image source={{ uri: restaurant.cover_image_url || FALLBACK_COVER }} style={styles.cover} contentFit="cover" />
            <View style={styles.heroBody}>
              <View style={styles.row}>
                <Text style={styles.name}>{restaurant.name}</Text>
                <Text style={styles.rating}>{restaurant.avg_rating} ★</Text>
              </View>
              <Text style={styles.muted}>{restaurant.description}</Text>
              <Text>
                {restaurant.cuisines.map((c) => c.name).join(', ')} · {restaurant.avg_prep_minutes} min · Delivery {rupees(restaurant.delivery_fee)} · {clockTime(restaurant.opening_time)}–{clockTime(restaurant.closing_time)}
              </Text>
              <Text style={styles.muted}>
                {restaurant.address_line} · {restaurant.phone}
              </Text>
              <Button title="Favourite restaurant" variant="outline" onPress={favourite} />
            </View>
          </View>
        ) : null}

        <MenuBlock title="Bestsellers" items={detail?.bestsellers} choice={choice} setChoice={setChoice} onAdd={add} onFavourite={favouriteDish} />
        <MenuBlock title="Special offers" items={detail?.offers} choice={choice} setChoice={setChoice} onAdd={add} onFavourite={favouriteDish} />
        <MenuBlock title="Full menu" items={detail?.menu} choice={choice} setChoice={setChoice} onAdd={add} onFavourite={favouriteDish} />

        <Text style={styles.section}>Ratings and reviews</Text>
        {detail?.reviews.map((review) => (
          <Card key={review.id}>
            <Text>
              {review.rating} ★ {review.comment}
            </Text>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}

function MenuBlock({
  title,
  items,
  choice,
  setChoice,
  onAdd,
  onFavourite,
}: {
  title: string;
  items?: Food[];
  choice: Record<string, FoodChoice>;
  setChoice: (value: Record<string, FoodChoice>) => void;
  onAdd: (food: Food) => void;
  onFavourite: (id: string) => void;
}) {
  if (!items?.length) return null;
  return (
    <View style={{ gap: Spacing.sm }}>
      <Text style={styles.section}>{title}</Text>
      {items.map((food) => {
        const selected = choice[food.id] || { quantity: 1, variant_id: food.variants[0]?.id, addon_ids: [], note: '' };
        return (
          <Card key={food.id}>
            <View style={styles.foodRow}>
              <Image source={{ uri: food.images?.[0]?.url || '' }} style={styles.foodImage} contentFit="cover" />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={styles.row}>
                  <View style={[styles.veg, { backgroundColor: food.is_veg ? Colors.veg : Colors.nonveg }]} />
                  <Text style={styles.foodName}>{food.name}</Text>
                  {!food.is_available ? <Text style={styles.muted}>Unavailable</Text> : null}
                </View>
                <Text style={styles.muted}>{food.description}</Text>
                <Text>
                  {rupees(food.discounted_price || food.price)}
                  {food.discounted_price ? <Text style={styles.strike}> {rupees(food.price)}</Text> : null}
                </Text>
                {food.allergens ? <Text style={styles.muted}>Allergens: {food.allergens}</Text> : null}
                {food.variants.length ? (
                  <View style={styles.wrap}>
                    {food.variants.map((variant) => (
                      <Pressable
                        key={variant.id}
                        onPress={() => setChoice({ ...choice, [food.id]: { ...selected, variant_id: variant.id } })}
                        style={[styles.option, selected.variant_id === variant.id ? styles.optionOn : null]}>
                        <Text>
                          {variant.name} {Number(variant.price_delta) ? `(+${rupees(variant.price_delta)})` : ''}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                {food.addons.length ? (
                  <View style={styles.wrap}>
                    {food.addons.map((addon) => {
                      const on = selected.addon_ids.includes(addon.id);
                      return (
                        <Pressable
                          key={addon.id}
                          onPress={() =>
                            setChoice({
                              ...choice,
                              [food.id]: {
                                ...selected,
                                addon_ids: on ? selected.addon_ids.filter((addonId) => addonId !== addon.id) : [...selected.addon_ids, addon.id],
                              },
                            })
                          }
                          style={[styles.option, on ? styles.optionOn : null]}>
                          <Text>
                            {addon.name} {rupees(addon.price)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                <View style={styles.row}>
                  <Text>Qty</Text>
                  <TextInput
                    keyboardType="number-pad"
                    value={String(selected.quantity)}
                    onChangeText={(value) =>
                      setChoice({ ...choice, [food.id]: { ...selected, quantity: Math.max(1, Number(value) || 1) } })
                    }
                    style={styles.qty}
                  />
                </View>
                <TextInput
                  placeholder="Special instructions"
                  placeholderTextColor={Colors.muted}
                  value={selected.note}
                  onChangeText={(note) => setChoice({ ...choice, [food.id]: { ...selected, note } })}
                  style={styles.note}
                />
              </View>
            </View>
            <View style={styles.actions}>
              <Button title="Favourite" variant="outline" onPress={() => onFavourite(food.id)} style={{ flex: 1 }} />
              <Button title="Add" disabled={!food.is_available} onPress={() => onAdd(food)} style={{ flex: 1 }} />
            </View>
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  hero: { backgroundColor: Colors.white, borderRadius: Radius.xl, overflow: 'hidden', borderWidth: 1, borderColor: Colors.border },
  cover: { height: 180, width: '100%', backgroundColor: '#FED7AA' },
  heroBody: { padding: Spacing.md, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  name: { flex: 1, fontSize: 24, fontWeight: '700', color: Colors.text },
  rating: { backgroundColor: '#FFEDD5', color: Colors.brandDark, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  muted: { color: Colors.muted },
  section: { fontSize: 22, fontWeight: '700', color: Colors.text },
  foodRow: { flexDirection: 'row', gap: 12 },
  foodImage: { width: 72, height: 72, borderRadius: Radius.md, backgroundColor: '#FED7AA' },
  veg: { width: 12, height: 12, borderRadius: 2 },
  foodName: { flex: 1, fontWeight: '700', color: Colors.text },
  strike: { textDecorationLine: 'line-through', color: Colors.muted },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  optionOn: { borderColor: Colors.brand, backgroundColor: '#FFEDD5' },
  qty: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, width: 56, padding: 6, color: Colors.text },
  note: { borderWidth: 1, borderColor: Colors.border, borderRadius: 8, padding: 8, color: Colors.text },
  actions: { flexDirection: 'row', gap: 8 },
});
