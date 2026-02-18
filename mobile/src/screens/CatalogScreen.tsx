// ============================================================
// src/screens/CatalogScreen.tsx
// ============================================================

import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, Image, ActivityIndicator, ScrollView,
  RefreshControl, StatusBar
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useProductsStore, useOrdersStore } from '../store';
import { Colors, Fonts, Spacing, BorderRadius, Shadows } from '../theme';
import { useNavigation } from '@react-navigation/native';

function WineTypeIndicator({ type }: { type: any }) {
  const typeColors: Record<string, string> = {
    'Rouge': Colors.wineRed,
    'Blanc': Colors.wineWhite,
    'Rosé': Colors.wineRose,
    'Champagne': Colors.wineChampagne,
    'Pétillant': Colors.wineSparkling,
  };
  return (
    <View style={[styles.typeIndicator, { backgroundColor: typeColors[type?.name] || Colors.textMuted }]}>
      <Text style={styles.typeText}>{type?.name}</Text>
    </View>
  );
}

function ProductCard({ product }: { product: any }) {
  const navigation = useNavigation<any>();
  const { favorites, toggleFavorite } = useProductsStore();
  const { addToCart } = useOrdersStore();
  const isFav = favorites.has(product.id);

  const getDiscountedPrice = () => {
    if (product.price_6bottles) {
      const discount = ((product.price_ht - product.price_6bottles) / product.price_ht * 100).toFixed(0);
      return `Dès -${discount}% à partir de 6 bouteilles`;
    }
    return null;
  };

  return (
    <TouchableOpacity
      style={styles.productCard}
      onPress={() => navigation.navigate('ProductDetail', { product })}
      activeOpacity={0.85}
    >
      {/* Image */}
      <View style={styles.productImageContainer}>
        {product.image_url
          ? <Image source={{ uri: product.image_url }} style={styles.productImage} resizeMode="contain" />
          : <View style={styles.productImagePlaceholder}>
              <Text style={styles.productImagePlaceholderIcon}>🍾</Text>
            </View>
        }
        {/* Badge Favori */}
        <TouchableOpacity
          style={styles.favButton}
          onPress={() => toggleFavorite(product.id)}
        >
          <Ionicons name={isFav ? 'heart' : 'heart-outline'} size={20} color={isFav ? Colors.burgundy : Colors.textMuted} />
        </TouchableOpacity>
      </View>

      {/* Infos */}
      <View style={styles.productInfo}>
        <WineTypeIndicator type={product.type} />
        <Text style={styles.productName} numberOfLines={2}>{product.name}</Text>
        <Text style={styles.productProducer}>{product.producer}</Text>
        <Text style={styles.productRegion}>{product.region?.name} {product.vintage ? `· ${product.vintage}` : ''}</Text>

        <View style={styles.productFooter}>
          <View>
            <Text style={styles.productPrice}>{product.price_ht?.toFixed(2)} € HT</Text>
            {getDiscountedPrice() && (
              <Text style={styles.productDiscount}>{getDiscountedPrice()}</Text>
            )}
          </View>
          <TouchableOpacity
            style={styles.addButton}
            onPress={() => addToCart(product, 1)}
          >
            <LinearGradient colors={[Colors.burgundy, Colors.burgundyLight]} style={styles.addButtonGradient}>
              <Ionicons name="add" size={20} color={Colors.cream} />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default function CatalogScreen() {
  const navigation = useNavigation<any>();
  const {
    products, isLoading, filters, regions, types,
    fetchProducts, fetchFilters, setFilter, resetFilters
  } = useProductsStore();
  const { cartCount } = useOrdersStore();
  const [showFilters, setShowFilters] = useState(false);
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    fetchProducts(1, true);
    fetchFilters();
  }, []);

  const handleSearch = useCallback((text: string) => {
    setSearchText(text);
    const timeout = setTimeout(() => setFilter('search', text), 400);
    return () => clearTimeout(timeout);
  }, []);

  const loadMore = () => {
    if (!isLoading && useProductsStore.getState().currentPage < useProductsStore.getState().totalPages) {
      fetchProducts(useProductsStore.getState().currentPage + 1);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <LinearGradient colors={[Colors.dark, Colors.darkCard]} style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={styles.headerTitle}>CATALOGUE</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity onPress={() => navigation.navigate('Cart')} style={styles.cartButton}>
              <Ionicons name="bag-outline" size={24} color={Colors.cream} />
              {cartCount() > 0 && (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{cartCount()}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Barre de recherche */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={Colors.textMuted} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            value={searchText}
            onChangeText={handleSearch}
            placeholder="Rechercher un vin, un domaine..."
            placeholderTextColor={Colors.textMuted}
          />
          {searchText.length > 0 && (
            <TouchableOpacity onPress={() => { setSearchText(''); setFilter('search', ''); }}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Filtres rapides */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickFilters}>
          <TouchableOpacity
            style={[styles.filterChip, !filters.type_id && styles.filterChipActive]}
            onPress={() => setFilter('type_id', null)}
          >
            <Text style={[styles.filterChipText, !filters.type_id && styles.filterChipTextActive]}>Tous</Text>
          </TouchableOpacity>
          {types.map(type => (
            <TouchableOpacity
              key={type.id}
              style={[styles.filterChip, filters.type_id === type.id && styles.filterChipActive]}
              onPress={() => setFilter('type_id', filters.type_id === type.id ? null : type.id)}
            >
              <View style={[styles.typeDot, { backgroundColor: type.color }]} />
              <Text style={[styles.filterChipText, filters.type_id === type.id && styles.filterChipTextActive]}>
                {type.name}
              </Text>
            </TouchableOpacity>
          ))}

          <TouchableOpacity
            style={styles.filterChip}
            onPress={() => setShowFilters(!showFilters)}
          >
            <Ionicons name="options-outline" size={14} color={Colors.gold} />
            <Text style={[styles.filterChipText, { color: Colors.gold, marginLeft: 4 }]}>Régions & Tri</Text>
          </TouchableOpacity>
        </ScrollView>

        {/* Filtres avancés */}
        {showFilters && (
          <View style={styles.advancedFilters}>
            <Text style={styles.filterSectionTitle}>RÉGION</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <TouchableOpacity
                style={[styles.filterChip, !filters.region_id && styles.filterChipActive]}
                onPress={() => setFilter('region_id', null)}
              >
                <Text style={[styles.filterChipText, !filters.region_id && styles.filterChipTextActive]}>Toutes</Text>
              </TouchableOpacity>
              {regions.map(region => (
                <TouchableOpacity
                  key={region.id}
                  style={[styles.filterChip, filters.region_id === region.id && styles.filterChipActive]}
                  onPress={() => setFilter('region_id', filters.region_id === region.id ? null : region.id)}
                >
                  <Text style={[styles.filterChipText, filters.region_id === region.id && styles.filterChipTextActive]}>
                    {region.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={[styles.filterSectionTitle, { marginTop: 12 }]}>TRI</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {[
                { key: 'name', label: 'Nom' },
                { key: 'price_asc', label: 'Prix ↑' },
                { key: 'price_desc', label: 'Prix ↓' },
                { key: 'newest', label: 'Récents' },
              ].map(sort => (
                <TouchableOpacity
                  key={sort.key}
                  style={[styles.filterChip, filters.sort === sort.key && styles.filterChipActive]}
                  onPress={() => setFilter('sort', sort.key)}
                >
                  <Text style={[styles.filterChipText, filters.sort === sort.key && styles.filterChipTextActive]}>
                    {sort.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </LinearGradient>

      {/* Liste produits */}
      <FlatList
        data={products}
        keyExtractor={item => item.id}
        numColumns={2}
        renderItem={({ item }) => <ProductCard product={item} />}
        contentContainerStyle={styles.productList}
        onEndReached={loadMore}
        onEndReachedThreshold={0.3}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && products.length === 0}
            onRefresh={() => fetchProducts(1, true)}
            tintColor={Colors.gold}
          />
        }
        ListFooterComponent={isLoading ? <ActivityIndicator color={Colors.gold} style={{ margin: 20 }} /> : null}
        ListEmptyComponent={
          !isLoading ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>🍾</Text>
              <Text style={styles.emptyText}>Aucun produit trouvé</Text>
              <TouchableOpacity onPress={resetFilters}>
                <Text style={styles.emptyAction}>Réinitialiser les filtres</Text>
              </TouchableOpacity>
            </View>
          ) : null
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  header: { paddingTop: 50, paddingBottom: Spacing.md },
  headerTop: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingHorizontal: Spacing.lg, marginBottom: Spacing.md,
  },
  headerTitle: {
    fontSize: Fonts.size.lg, color: Colors.cream,
    letterSpacing: 6, fontWeight: '300',
  },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  cartButton: { position: 'relative', padding: 4 },
  cartBadge: {
    position: 'absolute', top: -2, right: -2,
    backgroundColor: Colors.burgundy, borderRadius: 8,
    minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center',
  },
  cartBadgeText: { color: Colors.cream, fontSize: 10, fontWeight: 'bold' },
  searchBar: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.darkCard,
    marginHorizontal: Spacing.lg, marginBottom: Spacing.md,
    borderRadius: BorderRadius.sm, paddingHorizontal: Spacing.md,
    borderWidth: 1, borderColor: Colors.darkBorder,
  },
  searchInput: { flex: 1, color: Colors.textPrimary, paddingVertical: 10, fontSize: Fonts.size.md },
  quickFilters: { paddingLeft: Spacing.lg, marginBottom: Spacing.sm },
  filterChip: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1, borderColor: Colors.darkBorder,
    marginRight: 8, backgroundColor: Colors.darkCard,
  },
  filterChipActive: { backgroundColor: Colors.burgundyDark, borderColor: Colors.burgundy },
  filterChipText: { color: Colors.textSecondary, fontSize: Fonts.size.xs, letterSpacing: 0.5 },
  filterChipTextActive: { color: Colors.cream },
  typeDot: { width: 8, height: 8, borderRadius: 4, marginRight: 4 },
  advancedFilters: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm },
  filterSectionTitle: {
    color: Colors.gold, fontSize: Fonts.size.xs,
    letterSpacing: 2, marginBottom: 8,
  },
  productList: { padding: Spacing.sm },
  productCard: {
    flex: 1, margin: Spacing.sm,
    backgroundColor: Colors.darkCard,
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    borderWidth: 1, borderColor: Colors.darkBorder,
    ...Shadows.card,
  },
  productImageContainer: { height: 160, backgroundColor: Colors.darkElevated, position: 'relative' },
  productImage: { width: '100%', height: '100%' },
  productImagePlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  productImagePlaceholderIcon: { fontSize: 48 },
  favButton: {
    position: 'absolute', top: 8, right: 8,
    backgroundColor: Colors.overlay,
    borderRadius: BorderRadius.full, padding: 6,
  },
  productInfo: { padding: Spacing.md },
  typeIndicator: {
    alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2,
    borderRadius: 2, marginBottom: Spacing.sm, opacity: 0.9,
  },
  typeText: { color: Colors.dark, fontSize: 10, fontWeight: '600', letterSpacing: 0.5 },
  productName: {
    color: Colors.textPrimary, fontSize: Fonts.size.md,
    fontWeight: '500', marginBottom: 2,
  },
  productProducer: { color: Colors.textSecondary, fontSize: Fonts.size.xs, marginBottom: 2 },
  productRegion: { color: Colors.textMuted, fontSize: Fonts.size.xs, marginBottom: Spacing.md },
  productFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  productPrice: { color: Colors.gold, fontSize: Fonts.size.md, fontWeight: '600' },
  productDiscount: { color: Colors.success, fontSize: 10, marginTop: 2 },
  addButton: { borderRadius: BorderRadius.sm, overflow: 'hidden' },
  addButtonGradient: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xxl },
  emptyIcon: { fontSize: 48, marginBottom: Spacing.md },
  emptyText: { color: Colors.textSecondary, fontSize: Fonts.size.lg, marginBottom: Spacing.md },
  emptyAction: { color: Colors.gold, fontSize: Fonts.size.md },
});
