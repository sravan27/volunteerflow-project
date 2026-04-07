// src/components/TabBar.tsx
import { useRef } from 'react';
import { View, ScrollView, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { colors, spacing, fontSize } from '@vf/shared/design/tokens';

export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);

  return (
    <View style={[styles.wrapper, { paddingBottom: insets.bottom }]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label = typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title ?? route.name;
          const isFocused = state.index === index;
          const Icon = options.tabBarIcon;
          const badgeCount = (options as { tabBarBadgeCount?: number }).tabBarBadgeCount ?? 0;

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) navigation.navigate(route.name);
          };

          return (
            <TouchableOpacity
              key={route.key}
              onPress={onPress}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
            >
              <View style={styles.iconWrap}>
                {Icon?.({ color: isFocused ? colors.primary[600] : colors.neutral[400], size: 22, focused: isFocused })}
                {badgeCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{badgeCount > 9 ? '9+' : badgeCount}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.label, { color: isFocused ? colors.primary[600] : colors.neutral[400] }]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper:   { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: colors.neutral[200] },
  content:   { paddingHorizontal: spacing.xs },
  tab:       { alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: 4, minWidth: 64 },
  iconWrap:  { position: 'relative' },
  label:     { fontSize: fontSize.xs, marginTop: 3, fontWeight: '500' },
  badge:     { position: 'absolute', top: -4, right: -8, backgroundColor: colors.danger[500], borderRadius: 9999, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
});
