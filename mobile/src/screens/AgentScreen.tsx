// ============================================================
// src/screens/AgentScreen.tsx — Chat avec Vincent (Agent IA)
// ============================================================
// Fonctionnalités :
//   - Historique de conversation persistant (chargé depuis l'API)
//   - Envoi de messages texte
//   - Joindre un PDF ou fichier texte (expo-document-picker)
//   - Indicateur "Vincent réfléchit..."
//   - Bouton pour effacer la session et repartir de zéro

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform, StatusBar,
  ActivityIndicator, Animated, Easing,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { api, useAuthStore } from '../store';
import { Colors, Fonts, Spacing, BorderRadius } from '../theme';

// ── Types ────────────────────────────────────────────────────

interface ChatEntry {
  id:        string;
  role:      'user' | 'assistant';
  content:   string;
  timestamp: string;
  hasFile?:  boolean;
}

interface SelectedFile {
  uri:  string;
  name: string;
  type: string;
}

// ── Composant : bulle "Vincent réfléchit..." ────────────────

function ThinkingBubble() {
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulse = (dot: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(dot, { toValue: 1, duration: 400, useNativeDriver: true, easing: Easing.ease }),
          Animated.timing(dot, { toValue: 0, duration: 400, useNativeDriver: true, easing: Easing.ease }),
          Animated.delay(800 - delay),
        ])
      ).start();

    pulse(dot1, 0);
    pulse(dot2, 200);
    pulse(dot3, 400);
  }, []);

  const dotStyle = (anim: Animated.Value) => ({
    width: 7, height: 7, borderRadius: 4,
    backgroundColor: Colors.gold,
    marginHorizontal: 3,
    opacity: anim,
    transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }],
  });

  return (
    <View style={thinkingStyles.wrapper}>
      <View style={thinkingStyles.avatar}>
        <Text style={thinkingStyles.avatarText}>V</Text>
      </View>
      <View style={thinkingStyles.bubble}>
        <Text style={thinkingStyles.label}>Vincent réfléchit</Text>
        <View style={thinkingStyles.dots}>
          <Animated.View style={dotStyle(dot1)} />
          <Animated.View style={dotStyle(dot2)} />
          <Animated.View style={dotStyle(dot3)} />
        </View>
      </View>
    </View>
  );
}

const thinkingStyles = StyleSheet.create({
  wrapper:    { flexDirection: 'row', alignItems: 'flex-end', marginBottom: Spacing.md },
  avatar:     { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center', marginRight: Spacing.sm },
  avatarText: { color: Colors.dark, fontWeight: '700', fontSize: Fonts.size.sm },
  bubble:     { backgroundColor: Colors.darkCard, borderRadius: BorderRadius.lg, padding: Spacing.md, borderWidth: 1, borderColor: Colors.gold, flexDirection: 'row', alignItems: 'center' },
  label:      { color: Colors.textMuted, fontSize: Fonts.size.sm, marginRight: Spacing.sm },
  dots:       { flexDirection: 'row', alignItems: 'center' },
});

// ── Composant : une bulle de message ────────────────────────

function MessageBubble({ entry }: { entry: ChatEntry }) {
  const isUser = entry.role === 'user';
  const time   = new Date(entry.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <View style={[styles.bubbleWrapper, isUser ? styles.bubbleRight : styles.bubbleLeft]}>
      {!isUser && (
        <View style={styles.vincentAvatar}>
          <Text style={styles.vincentAvatarText}>V</Text>
        </View>
      )}
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleVincent]}>
        {entry.hasFile && (
          <View style={styles.fileChip}>
            <Ionicons name="document-attach" size={13} color={Colors.gold} />
            <Text style={styles.fileChipText}>Document joint</Text>
          </View>
        )}
        <Text style={[styles.bubbleText, isUser && styles.bubbleTextUser]}>
          {entry.content}
        </Text>
        <Text style={[styles.bubbleTime, isUser && styles.bubbleTimeUser]}>{time}</Text>
      </View>
    </View>
  );
}

// ── Écran principal ──────────────────────────────────────────

export default function AgentScreen() {
  const { profile } = useAuthStore();
  const [history,      setHistory]      = useState<ChatEntry[]>([]);
  const [input,        setInput]        = useState('');
  const [selectedFile, setSelectedFile] = useState<SelectedFile | null>(null);
  const [isSending,    setIsSending]    = useState(false);
  const [isLoading,    setIsLoading]    = useState(true);
  const [isThinking,   setIsThinking]   = useState(false);
  const flatListRef = useRef<FlatList>(null);

  // ── Charger l'historique depuis l'API au montage ──────────

  const loadHistory = useCallback(async () => {
    try {
      const data = await api.get('/api/agent/session');
      const entries: ChatEntry[] = (data.chat_history || []).map((m: any, i: number) => ({
        id:        `${i}-${m.timestamp}`,
        role:      m.role,
        content:   m.content,
        timestamp: m.timestamp,
        hasFile:   m.content?.includes('📎'),
      }));
      setHistory(entries);
    } catch {
      // Session vide ou erreur : on démarre avec le message de bienvenue
      setHistory([{
        id:        'welcome',
        role:      'assistant',
        content:   `Bonjour ${profile?.full_name?.split(' ')[0] || ''} ! Je suis Vincent, votre sommelier virtuel.\n\nJe peux vous aider à :\n• Trouver des vins selon vos besoins\n• Analyser des documents PDF (catalogues, factures)\n• Consulter votre historique de commandes\n\nQue puis-je faire pour vous ?`,
        timestamp: new Date().toISOString(),
      }]);
    } finally {
      setIsLoading(false);
    }
  }, [profile]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  // ── Sélection d'un fichier ────────────────────────────────

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/plain', 'text/csv'],
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        setSelectedFile({ uri: asset.uri, name: asset.name, type: asset.mimeType || 'application/octet-stream' });
      }
    } catch {
      // Annulé par l'utilisateur
    }
  };

  // ── Envoi du message ──────────────────────────────────────

  const sendMessage = async () => {
    const text = input.trim();
    if (!text && !selectedFile) return;

    const messageText = text || (selectedFile ? `Analyse ce document : ${selectedFile.name}` : '');
    const displayContent = selectedFile ? `${messageText} 📎 ${selectedFile.name}` : messageText;

    // Ajouter immédiatement le message dans l'UI
    const userEntry: ChatEntry = {
      id:        `user-${Date.now()}`,
      role:      'user',
      content:   displayContent,
      timestamp: new Date().toISOString(),
      hasFile:   !!selectedFile,
    };
    setHistory(prev => [...prev, userEntry]);
    setInput('');
    setSelectedFile(null);
    setIsSending(true);
    setIsThinking(true);

    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      const result = await api.postAgentMessage(messageText, selectedFile || undefined);

      const assistantEntry: ChatEntry = {
        id:        `vincent-${Date.now()}`,
        role:      'assistant',
        content:   result.response,
        timestamp: result.timestamp || new Date().toISOString(),
      };
      setHistory(prev => [...prev, assistantEntry]);
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err: any) {
      const errorEntry: ChatEntry = {
        id:        `error-${Date.now()}`,
        role:      'assistant',
        content:   `Désolé, une erreur est survenue : ${err.message}. Veuillez réessayer.`,
        timestamp: new Date().toISOString(),
      };
      setHistory(prev => [...prev, errorEntry]);
    } finally {
      setIsSending(false);
      setIsThinking(false);
    }
  };

  // ── Effacer la session ────────────────────────────────────

  const clearSession = async () => {
    try {
      await api.delete('/api/agent/session');
      setHistory([{
        id:        'reset',
        role:      'assistant',
        content:   'Conversation réinitialisée. Bonjour, comment puis-je vous aider ?',
        timestamp: new Date().toISOString(),
      }]);
    } catch {
      // Silently ignore
    }
  };

  // ── Rendu ─────────────────────────────────────────────────

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator color={Colors.gold} size="large" />
        <Text style={styles.loadingText}>Chargement de Vincent...</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
    >
      <StatusBar barStyle="light-content" />

      {/* ── Header ─────────────────────────────────────────── */}
      <LinearGradient colors={[Colors.dark, Colors.darkCard]} style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerAvatar}>
            <Text style={styles.headerAvatarText}>V</Text>
          </View>
          <View>
            <Text style={styles.headerName}>VINCENT</Text>
            <Text style={styles.headerRole}>Sommelier & Assistant IA</Text>
          </View>
        </View>
        <TouchableOpacity onPress={clearSession} style={styles.clearButton}>
          <Ionicons name="refresh-outline" size={20} color={Colors.textMuted} />
        </TouchableOpacity>
      </LinearGradient>

      {/* ── Messages ────────────────────────────────────────── */}
      <FlatList
        ref={flatListRef}
        data={history}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.messagesList}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd()}
        ListFooterComponent={isThinking ? <ThinkingBubble /> : null}
        renderItem={({ item }) => <MessageBubble entry={item} />}
      />

      {/* ── Fichier sélectionné ─────────────────────────────── */}
      {selectedFile && (
        <View style={styles.filePreview}>
          <Ionicons name="document-attach" size={16} color={Colors.gold} />
          <Text style={styles.filePreviewName} numberOfLines={1}>{selectedFile.name}</Text>
          <TouchableOpacity onPress={() => setSelectedFile(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* ── Zone de saisie ──────────────────────────────────── */}
      <View style={styles.inputArea}>
        {/* Bouton fichier */}
        <TouchableOpacity onPress={pickFile} style={styles.attachButton} disabled={isSending}>
          <Ionicons
            name={selectedFile ? 'document-attach' : 'attach-outline'}
            size={22}
            color={selectedFile ? Colors.gold : Colors.textMuted}
          />
        </TouchableOpacity>

        {/* Champ texte */}
        <TextInput
          style={styles.textInput}
          value={input}
          onChangeText={setInput}
          placeholder={selectedFile ? 'Message (optionnel)...' : 'Posez votre question...'}
          placeholderTextColor={Colors.textMuted}
          multiline
          maxLength={1000}
          editable={!isSending}
        />

        {/* Bouton envoyer */}
        <TouchableOpacity
          style={[styles.sendButton, (isSending || (!input.trim() && !selectedFile)) && styles.sendButtonDisabled]}
          onPress={sendMessage}
          disabled={isSending || (!input.trim() && !selectedFile)}
        >
          <LinearGradient colors={[Colors.gold, Colors.goldDark]} style={styles.sendGradient}>
            {isSending
              ? <ActivityIndicator size="small" color={Colors.dark} />
              : <Ionicons name="send" size={17} color={Colors.dark} />
            }
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// ── Styles ───────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.dark,
  },
  loadingContainer: {
    flex: 1, backgroundColor: Colors.dark,
    alignItems: 'center', justifyContent: 'center', gap: 16,
  },
  loadingText: {
    color: Colors.textMuted, fontSize: Fonts.size.md,
  },

  // Header
  header: {
    paddingTop: 50, paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: 1, borderBottomColor: Colors.darkBorder,
  },
  headerLeft:       { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  headerAvatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: Colors.goldLight,
  },
  headerAvatarText: { color: Colors.dark, fontWeight: '700', fontSize: Fonts.size.md },
  headerName: {
    color: Colors.cream, fontSize: Fonts.size.md,
    letterSpacing: 4, fontWeight: '300',
  },
  headerRole:     { color: Colors.gold, fontSize: Fonts.size.xs, marginTop: 2 },
  clearButton:    { padding: Spacing.sm },

  // Messages
  messagesList: {
    padding: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  bubbleWrapper: {
    flexDirection: 'row', alignItems: 'flex-end',
    marginBottom: Spacing.md, maxWidth: '82%',
  },
  bubbleLeft:  { alignSelf: 'flex-start' },
  bubbleRight: { alignSelf: 'flex-end', flexDirection: 'row-reverse' },

  vincentAvatar: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: Colors.gold,
    alignItems: 'center', justifyContent: 'center',
    marginRight: Spacing.sm, flexShrink: 0,
  },
  vincentAvatarText: { color: Colors.dark, fontWeight: '700', fontSize: Fonts.size.sm },

  bubble: {
    borderRadius: BorderRadius.lg, padding: Spacing.md,
    borderWidth: 1,
  },
  bubbleVincent: {
    backgroundColor: Colors.darkCard,
    borderColor: Colors.darkBorder,
  },
  bubbleUser: {
    backgroundColor: Colors.burgundyDark,
    borderColor: Colors.burgundy,
  },
  bubbleText: {
    color: Colors.textPrimary, fontSize: Fonts.size.md, lineHeight: 22,
  },
  bubbleTextUser: { color: Colors.cream },
  bubbleTime:     { color: Colors.textMuted, fontSize: 10, marginTop: 6 },
  bubbleTimeUser: { textAlign: 'right' },

  // Fichier joint dans la bulle
  fileChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: Colors.goldOverlay,
    borderRadius: BorderRadius.sm, paddingHorizontal: 8, paddingVertical: 4,
    marginBottom: Spacing.sm, alignSelf: 'flex-start',
    borderWidth: 1, borderColor: Colors.gold,
  },
  fileChipText: { color: Colors.gold, fontSize: Fonts.size.xs },

  // Fichier sélectionné (avant envoi)
  filePreview: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    backgroundColor: Colors.darkCard,
    marginHorizontal: Spacing.md, marginBottom: 2,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1, borderColor: Colors.gold,
  },
  filePreviewName: {
    flex: 1, color: Colors.gold, fontSize: Fonts.size.sm,
  },

  // Zone de saisie
  inputArea: {
    flexDirection: 'row', alignItems: 'flex-end',
    padding: Spacing.md,
    borderTopWidth: 1, borderTopColor: Colors.darkBorder,
    backgroundColor: Colors.darkCard,
    gap: Spacing.sm,
  },
  attachButton: {
    width: 40, height: 40,
    alignItems: 'center', justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    color: Colors.textPrimary, fontSize: Fonts.size.md,
    backgroundColor: Colors.darkElevated,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md, paddingVertical: 10,
    borderWidth: 1, borderColor: Colors.darkBorder,
    maxHeight: 100, lineHeight: 20,
  },
  sendButton:         { borderRadius: BorderRadius.md, overflow: 'hidden' },
  sendButtonDisabled: { opacity: 0.4 },
  sendGradient: {
    width: 42, height: 42,
    alignItems: 'center', justifyContent: 'center',
  },
});
