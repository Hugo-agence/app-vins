// ============================================================
// src/screens/MessagingScreen.tsx
// ============================================================

import React, { useEffect, useState, useRef } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, KeyboardAvoidingView, Platform, StatusBar, ActivityIndicator
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { api, useAuthStore } from '../store';
import { Colors, Fonts, Spacing, BorderRadius } from '../theme';

function ConversationItem({ conv, onPress }: { conv: any; onPress: () => void }) {
  const lastMsg = conv.messages?.[conv.messages.length - 1];
  const hasUnread = conv.messages?.some((m: any) => !m.is_read && m.sender_role === 'admin');

  return (
    <TouchableOpacity style={styles.convItem} onPress={onPress}>
      <View style={styles.convAvatar}>
        <Text style={styles.convAvatarText}>VP</Text>
      </View>
      <View style={styles.convContent}>
        <View style={styles.convHeader}>
          <Text style={styles.convSubject} numberOfLines={1}>
            {conv.subject || 'Discussion'}
          </Text>
          <Text style={styles.convTime}>
            {lastMsg ? new Date(lastMsg.sent_at).toLocaleDateString('fr-FR') : ''}
          </Text>
        </View>
        <Text style={[styles.convPreview, hasUnread && styles.convPreviewUnread]} numberOfLines={1}>
          {lastMsg?.content || 'Pas encore de message'}
        </Text>
      </View>
      {hasUnread && <View style={styles.unreadDot} />}
    </TouchableOpacity>
  );
}

function ChatScreen({ conversation, onBack }: { conversation: any; onBack: () => void }) {
  const { profile } = useAuthStore();
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const flatListRef = useRef<FlatList>(null);

  const fetchMessages = async () => {
    const data = await api.get(`/api/conversations/${conversation.id}/messages`);
    setMessages(data);
  };

  useEffect(() => {
    fetchMessages();
    const interval = setInterval(fetchMessages, 5000); // Polling toutes les 5s
    return () => clearInterval(interval);
  }, []);

  const sendMessage = async () => {
    if (!input.trim()) return;
    setIsSending(true);
    const content = input.trim();
    setInput('');
    try {
      await api.post(`/api/conversations/${conversation.id}/messages`, { content });
      await fetchMessages();
      flatListRef.current?.scrollToEnd();
    } finally {
      setIsSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.chatContainer} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Header chat */}
      <LinearGradient colors={[Colors.dark, Colors.darkCard]} style={styles.chatHeader}>
        <TouchableOpacity onPress={onBack} style={{ marginRight: Spacing.md }}>
          <Ionicons name="arrow-back" size={24} color={Colors.cream} />
        </TouchableOpacity>
        <View style={styles.chatAvatar}>
          <Text style={styles.chatAvatarText}>VP</Text>
        </View>
        <View>
          <Text style={styles.chatTitle}>Vino Pro</Text>
          <Text style={styles.chatSubtitle}>{conversation.subject || 'Discussion'}</Text>
        </View>
      </LinearGradient>

      {/* Messages */}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.messagesList}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd()}
        renderItem={({ item }) => {
          const isMe = item.sender_id === profile?.id;
          return (
            <View style={[styles.messageBubbleWrapper, isMe && styles.messageBubbleWrapperRight]}>
              <View style={[styles.messageBubble, isMe ? styles.messageBubbleMe : styles.messageBubbleOther]}>
                <Text style={[styles.messageText, isMe && styles.messageTextMe]}>
                  {item.content}
                </Text>
              </View>
              <Text style={styles.messageTime}>
                {new Date(item.sent_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          );
        }}
      />

      {/* Zone de saisie */}
      <View style={styles.inputArea}>
        <TextInput
          style={styles.messageInput}
          value={input}
          onChangeText={setInput}
          placeholder="Votre message..."
          placeholderTextColor={Colors.textMuted}
          multiline
        />
        <TouchableOpacity
          style={[styles.sendButton, (!input.trim() || isSending) && styles.sendButtonDisabled]}
          onPress={sendMessage}
          disabled={!input.trim() || isSending}
        >
          <LinearGradient colors={[Colors.burgundy, Colors.burgundyLight]} style={styles.sendButtonGradient}>
            <Ionicons name="send" size={18} color={Colors.cream} />
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

export default function MessagingScreen() {
  const [conversations, setConversations] = useState<any[]>([]);
  const [activeConv, setActiveConv] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newMessage, setNewMessage] = useState('');

  const fetchConversations = async () => {
    setIsLoading(true);
    const data = await api.get('/api/conversations');
    setConversations(data);
    setIsLoading(false);
  };

  useEffect(() => { fetchConversations(); }, []);

  const createConversation = async () => {
    if (!newMessage.trim()) return;
    const conv = await api.post('/api/conversations', {
      subject: newSubject || 'Nouvelle demande',
      first_message: newMessage
    });
    setShowNew(false);
    setNewSubject('');
    setNewMessage('');
    await fetchConversations();
    setActiveConv(conv);
  };

  if (activeConv) {
    return <ChatScreen conversation={activeConv} onBack={() => { setActiveConv(null); fetchConversations(); }} />;
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={[Colors.dark, Colors.darkCard]} style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>MESSAGERIE</Text>
          <TouchableOpacity onPress={() => setShowNew(!showNew)} style={styles.newConvButton}>
            <Ionicons name="add" size={20} color={Colors.gold} />
            <Text style={styles.newConvText}>Nouveau</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {/* Nouveau message */}
      {showNew && (
        <View style={styles.newConvForm}>
          <TextInput
            style={styles.newSubjectInput}
            value={newSubject}
            onChangeText={setNewSubject}
            placeholder="Objet (optionnel)"
            placeholderTextColor={Colors.textMuted}
          />
          <TextInput
            style={styles.newMessageInput}
            value={newMessage}
            onChangeText={setNewMessage}
            placeholder="Votre message..."
            placeholderTextColor={Colors.textMuted}
            multiline
            numberOfLines={4}
          />
          <TouchableOpacity style={styles.sendNewButton} onPress={createConversation}>
            <LinearGradient colors={[Colors.burgundy, Colors.burgundyLight]} style={styles.sendNewGradient}>
              <Text style={styles.sendNewText}>ENVOYER</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}

      {isLoading
        ? <ActivityIndicator color={Colors.gold} style={{ marginTop: 40 }} />
        : <FlatList
            data={conversations}
            keyExtractor={item => item.id}
            renderItem={({ item }) => (
              <ConversationItem conv={item} onPress={() => setActiveConv(item)} />
            )}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={styles.emptyIcon}>💬</Text>
                <Text style={styles.emptyText}>Aucune conversation</Text>
                <Text style={styles.emptySubtext}>Démarrez une nouvelle discussion avec votre représentant</Text>
              </View>
            }
          />
      }
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark },
  header: { paddingTop: 50, paddingBottom: Spacing.md },
  headerRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingHorizontal: Spacing.lg,
  },
  headerTitle: { color: Colors.cream, fontSize: Fonts.size.lg, letterSpacing: 6, fontWeight: '300' },
  newConvButton: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderWidth: 1, borderColor: Colors.gold,
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: BorderRadius.full,
  },
  newConvText: { color: Colors.gold, fontSize: Fonts.size.xs },
  newConvForm: {
    margin: Spacing.lg, backgroundColor: Colors.darkCard,
    borderRadius: BorderRadius.md, padding: Spacing.md,
    borderWidth: 1, borderColor: Colors.darkBorder,
  },
  newSubjectInput: {
    borderBottomWidth: 1, borderBottomColor: Colors.darkBorder,
    color: Colors.textPrimary, fontSize: Fonts.size.md,
    paddingVertical: Spacing.sm, marginBottom: Spacing.md,
  },
  newMessageInput: {
    color: Colors.textPrimary, fontSize: Fonts.size.md,
    minHeight: 80, textAlignVertical: 'top', marginBottom: Spacing.md,
  },
  sendNewButton: { borderRadius: BorderRadius.sm, overflow: 'hidden' },
  sendNewGradient: { paddingVertical: 12, alignItems: 'center' },
  sendNewText: { color: Colors.cream, letterSpacing: 3, fontSize: Fonts.size.xs, fontWeight: '600' },
  convItem: {
    flexDirection: 'row', alignItems: 'center',
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.darkBorder,
  },
  convAvatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.burgundy, alignItems: 'center', justifyContent: 'center',
    marginRight: Spacing.md,
  },
  convAvatarText: { color: Colors.cream, fontWeight: '700', fontSize: Fonts.size.sm },
  convContent: { flex: 1 },
  convHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  convSubject: { color: Colors.textPrimary, fontSize: Fonts.size.md, fontWeight: '500', flex: 1 },
  convTime: { color: Colors.textMuted, fontSize: Fonts.size.xs },
  convPreview: { color: Colors.textSecondary, fontSize: Fonts.size.sm },
  convPreviewUnread: { color: Colors.textPrimary, fontWeight: '500' },
  unreadDot: {
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: Colors.burgundy, marginLeft: Spacing.sm,
  },
  chatContainer: { flex: 1, backgroundColor: Colors.dark },
  chatHeader: {
    flexDirection: 'row', alignItems: 'center',
    paddingTop: 50, paddingBottom: Spacing.md, paddingHorizontal: Spacing.lg,
  },
  chatAvatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: Colors.burgundy, alignItems: 'center', justifyContent: 'center',
    marginRight: Spacing.md,
  },
  chatAvatarText: { color: Colors.cream, fontWeight: '700', fontSize: Fonts.size.xs },
  chatTitle: { color: Colors.cream, fontSize: Fonts.size.md, fontWeight: '500' },
  chatSubtitle: { color: Colors.textMuted, fontSize: Fonts.size.xs },
  messagesList: { padding: Spacing.md },
  messageBubbleWrapper: { marginBottom: Spacing.md, maxWidth: '80%' },
  messageBubbleWrapperRight: { alignSelf: 'flex-end' },
  messageBubble: {
    borderRadius: BorderRadius.lg, padding: Spacing.md,
    backgroundColor: Colors.darkCard, borderWidth: 1, borderColor: Colors.darkBorder,
  },
  messageBubbleMe: {
    backgroundColor: Colors.burgundyDark, borderColor: Colors.burgundy,
  },
  messageBubbleOther: {},
  messageText: { color: Colors.textPrimary, fontSize: Fonts.size.md, lineHeight: 22 },
  messageTextMe: { color: Colors.cream },
  messageTime: { color: Colors.textMuted, fontSize: 10, marginTop: 4, marginHorizontal: 4 },
  inputArea: {
    flexDirection: 'row', alignItems: 'flex-end',
    padding: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.darkBorder,
    backgroundColor: Colors.darkCard,
  },
  messageInput: {
    flex: 1, color: Colors.textPrimary, fontSize: Fonts.size.md,
    maxHeight: 100, marginRight: Spacing.sm,
    backgroundColor: Colors.darkElevated, borderRadius: BorderRadius.md,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.darkBorder,
  },
  sendButton: { borderRadius: BorderRadius.md, overflow: 'hidden' },
  sendButtonDisabled: { opacity: 0.5 },
  sendButtonGradient: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingTop: 60, paddingHorizontal: Spacing.xl },
  emptyIcon: { fontSize: 48, marginBottom: Spacing.md },
  emptyText: { color: Colors.textSecondary, fontSize: Fonts.size.lg, marginBottom: Spacing.sm },
  emptySubtext: { color: Colors.textMuted, fontSize: Fonts.size.md, textAlign: 'center' },
});
