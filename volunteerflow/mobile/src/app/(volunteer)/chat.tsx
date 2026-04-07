// src/app/(volunteer)/chat.tsx
import React, { useState, useCallback } from 'react';
import { View, FlatList, Text, TextInput, StyleSheet, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { Send } from 'lucide-react-native';
import { useOrgChat } from '@/hooks/useOrgChat';
import { useAuthStore } from '@/store/auth';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';
import type { ChatMessage } from '@/hooks/useOrgChat';

function getInitials(name: string) {
  return (name ?? '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
}

const MessageBubble = React.memo(function MessageBubble({ msg, isMe }: { msg: ChatMessage; isMe: boolean }) {
  return (
    <View style={[styles.bubbleRow, isMe && styles.bubbleRowMe]}>
      {!isMe && (
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(msg.senderName)}</Text>
        </View>
      )}
      <View style={[styles.bubble, isMe && styles.bubbleMe]}>
        {!isMe && <Text style={styles.senderName}>{msg.senderName}</Text>}
        <Text style={[styles.bubbleText, isMe && styles.bubbleTextMe]}>{msg.body}</Text>
        <Text style={[styles.bubbleTime, isMe && styles.bubbleTimeMe]}>
          {new Date(msg.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
        </Text>
      </View>
    </View>
  );
});

export default function ChatScreen() {
  const user = useAuthStore(s => s.user);
  const { chatEnabled, isArchived, messages, connected, sendMessage } = useOrgChat();
  const [input, setInput] = useState('');

  const myName = user ? (formatName(user.firstName, user.lastName) ?? '') : '';

  const handleSend = useCallback(() => {
    if (!input.trim()) return;
    sendMessage(input.trim());
    setInput('');
  }, [input, sendMessage]);

  const renderItem = useCallback(({ item }: { item: ChatMessage }) => (
    <MessageBubble msg={item} isMe={item.senderName === myName} />
  ), [myName]);

  if (chatEnabled === null) {
    return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  }

  if (!chatEnabled) {
    return (
      <View style={styles.center}>
        <Text style={styles.centerText}>Chat is not available for your organization.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {!connected && (
        <View style={styles.statusBar}>
          <Text style={styles.statusText}>Connecting…</Text>
        </View>
      )}
      {isArchived && (
        <View style={[styles.statusBar, styles.archivedBar]}>
          <Text style={styles.statusText}>This chat is archived — read only</Text>
        </View>
      )}

      <FlatList
        data={messages}
        keyExtractor={m => m.id}
        inverted
        contentContainerStyle={styles.messageList}
        renderItem={renderItem}
        ListEmptyComponent={<Text style={styles.emptyChat}>No messages yet. Say hello!</Text>}
      />

      {!isArchived && (
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Message…"
            placeholderTextColor={colors.neutral[400]}
            multiline
            maxLength={1000}
            returnKeyType="send"
            onSubmitEditing={handleSend}
            blurOnSubmit={false}
          />
          <TouchableOpacity style={[styles.sendBtn, !input.trim() && styles.sendBtnDisabled]} onPress={handleSend} disabled={!input.trim()}>
            <Send size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container:      { flex: 1, backgroundColor: colors.neutral[100] },
  center:         { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  centerText:     { fontSize: fontSize.base, color: colors.neutral[400], textAlign: 'center' },
  statusBar:      { backgroundColor: colors.neutral[200], padding: spacing.sm, alignItems: 'center' },
  archivedBar:    { backgroundColor: colors.warning[50] },
  statusText:     { fontSize: fontSize.xs, color: colors.neutral[600] },
  messageList:    { padding: spacing.md, gap: spacing.sm, flexGrow: 1, justifyContent: 'flex-end' },
  emptyChat:      { textAlign: 'center', color: colors.neutral[400], fontSize: fontSize.sm },
  bubbleRow:      { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginBottom: spacing.xs },
  bubbleRowMe:    { flexDirection: 'row-reverse' },
  avatar:         { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primary[100], justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  avatarText:     { fontSize: fontSize.xs, fontWeight: fontWeight.bold, color: colors.primary[700] },
  bubble:         { maxWidth: '75%', backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.sm, gap: 2, borderBottomLeftRadius: 4 },
  bubbleMe:       { backgroundColor: colors.primary[600], borderBottomLeftRadius: radius.lg, borderBottomRightRadius: 4 },
  senderName:     { fontSize: fontSize.xs, fontWeight: fontWeight.semibold, color: colors.primary[600] },
  bubbleText:     { fontSize: fontSize.base, color: colors.neutral[900], lineHeight: 20 },
  bubbleTextMe:   { color: '#fff' },
  bubbleTime:     { fontSize: 10, color: colors.neutral[400], alignSelf: 'flex-end' },
  bubbleTimeMe:   { color: colors.primary[200] ?? '#bae6fd' },
  inputRow:       { flexDirection: 'row', alignItems: 'flex-end', padding: spacing.sm, gap: spacing.sm, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.neutral[200] },
  input:          { flex: 1, borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: fontSize.base, color: colors.neutral[900], maxHeight: 100 },
  sendBtn:        { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary[600], justifyContent: 'center', alignItems: 'center' },
  sendBtnDisabled:{ backgroundColor: colors.neutral[300] },
});
