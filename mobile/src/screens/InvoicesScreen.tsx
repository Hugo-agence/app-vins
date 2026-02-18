// ============================================================
// src/screens/InvoicesScreen.tsx
// ============================================================

import React, { useEffect, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  ActivityIndicator, RefreshControl, Linking, StatusBar
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../store';
import { Colors, Fonts, Spacing, BorderRadius, Shadows } from '../theme';

const STATUS_CONFIG = {
  open: {
    label: 'Ouverte',
    color: Colors.info,
    icon: 'document-outline',
    bg: 'rgba(74, 144, 217, 0.15)',
  },
  overdue: {
    label: 'En retard',
    color: Colors.error,
    icon: 'alert-circle',
    bg: 'rgba(224, 82, 82, 0.15)',
  },
  paid: {
    label: 'Payée',
    color: Colors.success,
    icon: 'checkmark-circle',
    bg: 'rgba(76, 175, 118, 0.15)',
  },
  cancelled: {
    label: 'Annulée',
    color: Colors.textMuted,
    icon: 'close-circle',
    bg: 'rgba(107, 90, 82, 0.15)',
  },
};

function InvoiceCard({ invoice }: { invoice: any }) {
  const status = STATUS_CONFIG[invoice.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.open;
  
  const daysUntilDue = invoice.due_date
    ? Math.floor((new Date(invoice.due_date).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  const getDueDateLabel = () => {
    if (!invoice.due_date) return null;
    if (invoice.status === 'paid') return null;
    if (daysUntilDue === null) return null;
    if (daysUntilDue < 0) return `En retard de ${Math.abs(daysUntilDue)} jour${Math.abs(daysUntilDue) > 1 ? 's' : ''}`;
    if (daysUntilDue === 0) return 'Échéance aujourd\'hui';
    if (daysUntilDue <= 7) return `Due dans ${daysUntilDue} jour${daysUntilDue > 1 ? 's' : ''}`;
    return `Due le ${new Date(invoice.due_date).toLocaleDateString('fr-FR')}`;
  };

  return (
    <View style={styles.invoiceCard}>
      {/* Status bar latérale */}
      <View style={[styles.statusBar, { backgroundColor: status.color }]} />

      <View style={styles.invoiceContent}>
        {/* En-tête */}
        <View style={styles.invoiceHeader}>
          <View>
            <Text style={styles.invoiceNumber}>{invoice.invoice_number}</Text>
            <Text style={styles.invoiceDate}>
              Émise le {new Date(invoice.issued_date).toLocaleDateString('fr-FR')}
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
            <Ionicons name={status.icon as any} size={14} color={status.color} />
            <Text style={[styles.statusLabel, { color: status.color }]}>{status.label}</Text>
          </View>
        </View>

        {/* Séparateur doré */}
        <View style={styles.separator} />

        {/* Montants */}
        <View style={styles.invoiceAmounts}>
          <View>
            <Text style={styles.amountLabel}>MONTANT HT</Text>
            <Text style={styles.amountValue}>{invoice.amount_ht?.toFixed(2)} €</Text>
          </View>
          <View style={styles.amountDivider} />
          <View>
            <Text style={styles.amountLabel}>MONTANT TTC</Text>
            <Text style={[styles.amountValue, { color: Colors.gold }]}>
              {invoice.amount_ttc?.toFixed(2)} €
            </Text>
          </View>
          {invoice.amount_paid > 0 && (
            <>
              <View style={styles.amountDivider} />
              <View>
                <Text style={styles.amountLabel}>PAYÉ</Text>
                <Text style={[styles.amountValue, { color: Colors.success }]}>
                  {invoice.amount_paid?.toFixed(2)} €
                </Text>
              </View>
            </>
          )}
        </View>

        {/* Date d'échéance */}
        {getDueDateLabel() && (
          <View style={[styles.dueDateBanner, {
            backgroundColor: daysUntilDue !== null && daysUntilDue < 0
              ? 'rgba(224, 82, 82, 0.1)'
              : daysUntilDue !== null && daysUntilDue <= 7
              ? 'rgba(240, 165, 0, 0.1)'
              : 'rgba(74, 144, 217, 0.1)'
          }]}>
            <Ionicons
              name="time-outline"
              size={14}
              color={daysUntilDue !== null && daysUntilDue < 0 ? Colors.error : daysUntilDue !== null && daysUntilDue <= 7 ? Colors.warning : Colors.info}
            />
            <Text style={[styles.dueDateText, {
              color: daysUntilDue !== null && daysUntilDue < 0 ? Colors.error : daysUntilDue !== null && daysUntilDue <= 7 ? Colors.warning : Colors.info
            }]}>
              {getDueDateLabel()}
            </Text>
          </View>
        )}

        {/* Action PDF */}
        {invoice.pdf_url && (
          <TouchableOpacity
            style={styles.pdfButton}
            onPress={() => Linking.openURL(invoice.pdf_url)}
          >
            <Ionicons name="document-attach-outline" size={16} color={Colors.cream} />
            <Text style={styles.pdfButtonText}>Voir la facture PDF</Text>
            <Ionicons name="open-outline" size={14} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

export default function InvoicesScreen() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [summary, setSummary] = useState({ open: 0, overdue: 0, paid: 0 });

  const fetchInvoices = async () => {
    setIsLoading(true);
    try {
      const params = activeFilter ? `?status=${activeFilter}` : '';
      const data = await api.get(`/api/invoices${params}`);
      setInvoices(data.invoices || []);

      // Calculer le résumé
      const all = await api.get('/api/invoices');
      const allInvoices = all.invoices || [];
      setSummary({
        open: allInvoices.filter((i: any) => i.status === 'open').length,
        overdue: allInvoices.filter((i: any) => i.status === 'overdue').length,
        paid: allInvoices.filter((i: any) => i.status === 'paid').length,
      });
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => { fetchInvoices(); }, [activeFilter]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <LinearGradient colors={[Colors.dark, Colors.darkCard]} style={styles.header}>
        <Text style={styles.headerTitle}>MES FACTURES</Text>

        {/* Résumé */}
        <View style={styles.summaryRow}>
          <View style={styles.summaryCard}>
            <Text style={[styles.summaryCount, { color: Colors.info }]}>{summary.open}</Text>
            <Text style={styles.summaryLabel}>Ouvertes</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={[styles.summaryCount, { color: Colors.error }]}>{summary.overdue}</Text>
            <Text style={styles.summaryLabel}>En retard</Text>
          </View>
          <View style={styles.summaryCard}>
            <Text style={[styles.summaryCount, { color: Colors.success }]}>{summary.paid}</Text>
            <Text style={styles.summaryLabel}>Payées</Text>
          </View>
        </View>

        {/* Filtres */}
        <View style={styles.filterRow}>
          {[null, 'open', 'overdue', 'paid'].map(f => (
            <TouchableOpacity
              key={f || 'all'}
              style={[styles.filterTab, activeFilter === f && styles.filterTabActive]}
              onPress={() => setActiveFilter(f)}
            >
              <Text style={[styles.filterTabText, activeFilter === f && styles.filterTabTextActive]}>
                {f === null ? 'Toutes' : STATUS_CONFIG[f as keyof typeof STATUS_CONFIG]?.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </LinearGradient>

      <FlatList
        data={invoices}
        keyExtractor={item => item.id}
        renderItem={({ item }) => <InvoiceCard invoice={item} />}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={fetchInvoices} tintColor={Colors.gold} />}
        ListEmptyComponent={
          !isLoading ? (
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>📄</Text>
              <Text style={styles.emptyText}>Aucune facture</Text>
            </View>
          ) : <ActivityIndicator color={Colors.gold} style={{ marginTop: 40 }} />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  header: { paddingTop: 50, paddingBottom: Spacing.md },
  headerTitle: {
    color: Colors.cream, fontSize: Fonts.size.lg,
    letterSpacing: 6, fontWeight: '300',
    paddingHorizontal: Spacing.lg, marginBottom: Spacing.lg,
  },
  summaryRow: {
    flexDirection: 'row', marginHorizontal: Spacing.lg,
    marginBottom: Spacing.lg, gap: Spacing.sm,
  },
  summaryCard: {
    flex: 1, backgroundColor: Colors.darkElevated,
    borderRadius: BorderRadius.sm, padding: Spacing.md,
    alignItems: 'center', borderWidth: 1, borderColor: Colors.darkBorder,
  },
  summaryCount: { fontSize: Fonts.size.xxl, fontWeight: '700', marginBottom: 2 },
  summaryLabel: { color: Colors.textMuted, fontSize: Fonts.size.xs, letterSpacing: 0.5 },
  filterRow: {
    flexDirection: 'row', paddingHorizontal: Spacing.lg, gap: Spacing.sm,
  },
  filterTab: {
    paddingHorizontal: 14, paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1, borderColor: Colors.darkBorder,
    backgroundColor: Colors.darkCard,
  },
  filterTabActive: { backgroundColor: Colors.burgundyDark, borderColor: Colors.burgundy },
  filterTabText: { color: Colors.textMuted, fontSize: Fonts.size.xs },
  filterTabTextActive: { color: Colors.cream },
  list: { padding: Spacing.md },
  invoiceCard: {
    flexDirection: 'row', backgroundColor: Colors.darkCard,
    borderRadius: BorderRadius.md, marginBottom: Spacing.md,
    overflow: 'hidden', borderWidth: 1, borderColor: Colors.darkBorder,
    ...Shadows.card,
  },
  statusBar: { width: 4 },
  invoiceContent: { flex: 1, padding: Spacing.md },
  invoiceHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'flex-start', marginBottom: Spacing.md,
  },
  invoiceNumber: { color: Colors.cream, fontSize: Fonts.size.md, fontWeight: '600' },
  invoiceDate: { color: Colors.textMuted, fontSize: Fonts.size.xs, marginTop: 2 },
  statusBadge: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: BorderRadius.full, gap: 4,
  },
  statusLabel: { fontSize: Fonts.size.xs, fontWeight: '500' },
  separator: { height: 1, backgroundColor: Colors.darkBorder, marginBottom: Spacing.md },
  invoiceAmounts: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md },
  amountLabel: {
    color: Colors.textMuted, fontSize: 10,
    letterSpacing: 1, textTransform: 'uppercase', marginBottom: 2,
  },
  amountValue: { color: Colors.textPrimary, fontSize: Fonts.size.md, fontWeight: '600' },
  amountDivider: { width: 1, height: 30, backgroundColor: Colors.darkBorder, marginHorizontal: Spacing.md },
  dueDateBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    padding: 8, borderRadius: BorderRadius.sm, marginBottom: Spacing.md,
  },
  dueDateText: { fontSize: Fonts.size.xs, fontWeight: '500' },
  pdfButton: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: Colors.darkElevated, borderRadius: BorderRadius.sm,
    padding: Spacing.sm, borderWidth: 1, borderColor: Colors.darkBorder,
  },
  pdfButtonText: { flex: 1, color: Colors.cream, fontSize: Fonts.size.xs },
  empty: { alignItems: 'center', paddingTop: 60 },
  emptyIcon: { fontSize: 48, marginBottom: Spacing.md },
  emptyText: { color: Colors.textSecondary, fontSize: Fonts.size.lg },
});
