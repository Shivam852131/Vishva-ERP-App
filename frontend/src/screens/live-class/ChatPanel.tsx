import { timeOf } from './helpers';
import sharedStyles from './sharedStyles';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, Alert } from 'react-native';
import { Send, MessageCircle } from 'lucide-react-native';
import { useAuth } from '@/src/providers/AuthContext';
import { api } from '@/src/api';
import type { LiveMessage } from '@/src/types';
import { theme } from '@/src/theme';
import { EmptyState } from '@/src/ui';
import { subscribeRealtime } from '@/src/realtime/socket';

export default function ChatPanel({ sessionId, initial, canPost }: {
  sessionId: string;
  initial: LiveMessage[];
  canPost: boolean;
}) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<LiveMessage[]>(initial);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!initial.length) return;
    setMessages(prev => {
      const seen = new Set(prev.map(m => m.id));
      const missing = initial.filter(m => !seen.has(m.id));
      return missing.length ? [...prev, ...missing] : prev;
    });
  }, [initial]);

  useEffect(() => {
    return subscribeRealtime<LiveMessage>('live:message', incoming => {
      setMessages(prev => (prev.some(m => m.id === incoming.id) ? prev : [...prev, incoming]));
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    return () => clearTimeout(timer);
  }, [messages.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setText('');
    try {
      const sent = await api<LiveMessage>(`/live-classes/${sessionId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text: body }),
      });
      setMessages(prev => (prev.some(m => m.id === sent.id) ? prev : [...prev, sent]));
    } catch (e: any) {
      setText(body);
      Alert.alert('Message not sent', e?.message || 'Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={sharedStyles.panelWrap}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={sharedStyles.panelScrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {messages.length === 0 ? (
          <EmptyState
            title="No messages yet"
            sub="Say hello to get the conversation started."
            icon={<MessageCircle size={40} color={theme.colors.muted} />}
          />
        ) : (
          messages.map(message => {
            const mine = String(message.author_id) === String(user?.id);
            return (
              <View key={message.id} style={[styles.msgRow, mine && styles.msgRowEnd]}>
                <View style={[styles.msgBubble, mine ? styles.msgMine : styles.msgTheirs]}>
                  {!mine && (
                    <Text style={[styles.msgAuthor, message.author_role === 'faculty' && styles.msgAuthorHost]}>
                      {message.author_name}
                      {message.author_role === 'faculty' ? '  \u00B7  Host' : ''}
                    </Text>
                  )}
                  <Text style={[styles.msgText, mine && styles.msgTextMine]}>{message.text}</Text>
                  <Text style={[styles.msgTime, mine && styles.msgTimeMine]}>{timeOf(message.created_at)}</Text>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {canPost ? (
        <View style={sharedStyles.composer}>
          <TextInput
            style={sharedStyles.composerInput}
            value={text}
            onChangeText={setText}
            placeholder="Type a message..."
            placeholderTextColor={theme.colors.muted}
            multiline
            maxLength={1000}
          />
          <Pressable
            onPress={send}
            disabled={!text.trim() || sending}
            style={[sharedStyles.sendBtn, (!text.trim() || sending) && sharedStyles.sendBtnDisabled]}
            accessibilityLabel="Send message"
           accessibilityRole="button" hitSlop={8}>
            {sending ? <ActivityIndicator color={theme.colors.white} size="small" /> : <Send size={16} color={theme.colors.white} />}
          </Pressable>
        </View>
      ) : (
        <View style={sharedStyles.disabledBar}>
          <Text style={sharedStyles.disabledText}>Chat is disabled for this class.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  msgRow: { flexDirection: 'row' },
  msgRowEnd: { justifyContent: 'flex-end' },
  msgBubble: { maxWidth: '80%', borderRadius: theme.radius.lg, paddingHorizontal: theme.screen.pad(12), paddingVertical: 8, gap: 3 },
  msgMine: { backgroundColor: theme.colors.brandPrimary, borderBottomRightRadius: 4 },
  msgTheirs: { backgroundColor: theme.colors.surfaceSecondary, borderWidth: 1, borderColor: theme.colors.border, borderBottomLeftRadius: 4 },
  msgAuthor: { fontSize: 10, fontWeight: '700', color: theme.colors.brandPrimary },
  msgAuthorHost: { color: theme.colors.red600 },
  msgText: { fontSize: 13, color: theme.colors.onSurface, lineHeight: 18 },
  msgTextMine: { color: theme.colors.white },
  msgTime: { fontSize: 9, color: theme.colors.muted, alignSelf: 'flex-end' },
  msgTimeMine: { color: 'rgba(255,255,255,0.7)' }
});
