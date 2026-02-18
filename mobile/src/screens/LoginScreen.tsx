// ============================================================
// src/screens/LoginScreen.tsx
// ============================================================

import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, Platform, ActivityIndicator,
  StatusBar, Dimensions, Alert
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuthStore } from '../store';
import { Colors, Fonts, Spacing } from '../theme';

const { width, height } = Dimensions.get('window');

export default function LoginScreen({ navigation }: any) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const login = useAuthStore(s => s.login);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert('Champs requis', 'Veuillez saisir votre email et mot de passe.');
      return;
    }
    setIsLoading(true);
    try {
      await login(email.trim().toLowerCase(), password);
    } catch (error: any) {
      Alert.alert('Connexion impossible', error.message || 'Vérifiez vos identifiants.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <StatusBar barStyle="light-content" />
      
      <LinearGradient
        colors={[Colors.dark, Colors.burgundyDark, Colors.dark]}
        locations={[0, 0.5, 1]}
        style={styles.gradient}
      />

      {/* Motif décoratif */}
      <View style={styles.decorativeCircle1} />
      <View style={styles.decorativeCircle2} />

      <View style={styles.content}>
        {/* Logo / Titre */}
        <View style={styles.header}>
          <Text style={styles.logoSymbol}>🍷</Text>
          <Text style={styles.appName}>VINO PRO</Text>
          <View style={styles.goldLine} />
          <Text style={styles.tagline}>Espace Clients Professionnels</Text>
        </View>

        {/* Formulaire */}
        <View style={styles.form}>
          <View style={styles.inputWrapper}>
            <Text style={styles.inputLabel}>Adresse email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              placeholderTextColor={Colors.textMuted}
              placeholder="votre@email.com"
            />
          </View>

          <View style={styles.inputWrapper}>
            <Text style={styles.inputLabel}>Mot de passe</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholderTextColor={Colors.textMuted}
              placeholder="••••••••"
            />
          </View>

          <TouchableOpacity style={styles.forgotPassword}>
            <Text style={styles.forgotPasswordText}>Mot de passe oublié ?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.loginButton, isLoading && styles.loginButtonDisabled]}
            onPress={handleLogin}
            disabled={isLoading}
          >
            <LinearGradient
              colors={[Colors.burgundy, Colors.burgundyLight]}
              style={styles.loginButtonGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            >
              {isLoading
                ? <ActivityIndicator color={Colors.cream} />
                : <Text style={styles.loginButtonText}>SE CONNECTER</Text>
              }
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {/* Bas de page */}
        <View style={styles.footer}>
          <View style={styles.goldLine} />
          <Text style={styles.footerText}>Espace réservé aux professionnels agréés</Text>
          <Text style={styles.contactText}>Pour un accès, contactez votre représentant commercial</Text>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  gradient: { ...StyleSheet.absoluteFillObject },
  decorativeCircle1: {
    position: 'absolute', top: -100, right: -100,
    width: 300, height: 300, borderRadius: 150,
    backgroundColor: Colors.burgundy, opacity: 0.15,
  },
  decorativeCircle2: {
    position: 'absolute', bottom: -50, left: -80,
    width: 250, height: 250, borderRadius: 125,
    backgroundColor: Colors.gold, opacity: 0.08,
  },
  content: {
    flex: 1, padding: Spacing.xl,
    justifyContent: 'center',
  },
  header: { alignItems: 'center', marginBottom: Spacing.xxl },
  logoSymbol: { fontSize: 52, marginBottom: Spacing.sm },
  appName: {
    fontSize: 38, color: Colors.cream,
    letterSpacing: 12, fontWeight: '300',
    marginBottom: Spacing.md,
  },
  goldLine: {
    width: 60, height: 1,
    backgroundColor: Colors.gold,
    marginVertical: Spacing.md,
  },
  tagline: {
    fontSize: Fonts.size.sm, color: Colors.textSecondary,
    letterSpacing: 2, textTransform: 'uppercase',
  },
  form: { marginBottom: Spacing.xl },
  inputWrapper: { marginBottom: Spacing.lg },
  inputLabel: {
    fontSize: Fonts.size.xs, color: Colors.gold,
    letterSpacing: 2, textTransform: 'uppercase',
    marginBottom: Spacing.sm,
  },
  input: {
    borderWidth: 1, borderColor: Colors.darkBorder,
    backgroundColor: Colors.darkCard,
    borderRadius: 2, padding: Spacing.md,
    color: Colors.textPrimary, fontSize: Fonts.size.md,
  },
  forgotPassword: { alignItems: 'flex-end', marginBottom: Spacing.xl },
  forgotPasswordText: { color: Colors.textSecondary, fontSize: Fonts.size.sm },
  loginButton: { borderRadius: 2, overflow: 'hidden' },
  loginButtonDisabled: { opacity: 0.7 },
  loginButtonGradient: {
    paddingVertical: Spacing.md + 2,
    alignItems: 'center',
  },
  loginButtonText: {
    color: Colors.cream, fontSize: Fonts.size.sm,
    letterSpacing: 4, fontWeight: '600',
  },
  footer: { alignItems: 'center', paddingTop: Spacing.xxl },
  footerText: {
    color: Colors.textMuted, fontSize: Fonts.size.xs,
    letterSpacing: 1, textAlign: 'center', marginBottom: Spacing.sm,
  },
  contactText: {
    color: Colors.textMuted, fontSize: Fonts.size.xs,
    textAlign: 'center',
  },
});
