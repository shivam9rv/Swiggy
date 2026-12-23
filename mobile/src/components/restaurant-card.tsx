import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { FALLBACK_COVER, rupees } from '@/lib/format';
import type { Restaurant } from '@/lib/types';

export function RestaurantCard({ restaurant }: { restaurant: Restaurant }) {
  return (
    <Link href={`/restaurants/${restaurant.id}`} asChild>
      <Pressable style={styles.card}>
        <Image source={{ uri: restaurant.cover_image_url || FALLBACK_COVER }} style={styles.image} contentFit="cover" />
        <View style={styles.body}>
          <View style={styles.row}>
            <Text style={styles.name}>{restaurant.name}</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{restaurant.avg_rating} ★</Text>
            </View>
          </View>
          {restaurant.description ? (
            <Text style={styles.muted} numberOfLines={2}>
              {restaurant.description}
            </Text>
          ) : null}
          {restaurant.address_line ? <Text style={styles.tiny}>{restaurant.address_line}</Text> : null}
          <Text style={styles.tiny}>
            {restaurant.avg_prep_minutes} min · {rupees(restaurant.cost_for_two)} for two · Delivery {rupees(restaurant.delivery_fee)}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  image: { height: 140, width: '100%', backgroundColor: '#FED7AA' },
  body: { padding: Spacing.md, gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' },
  name: { flex: 1, fontSize: 16, fontWeight: '700', color: Colors.text },
  badge: { backgroundColor: '#FFEDD5', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: Colors.brandDark, fontWeight: '700', fontSize: 12 },
  muted: { color: Colors.muted, fontSize: 13 },
  tiny: { color: Colors.muted, fontSize: 12 },
});
