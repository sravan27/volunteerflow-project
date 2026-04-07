// src/components/TabBar.tsx
import { useState, useCallback } from 'react';
import { View, TouchableOpacity, Text, StyleSheet, Modal, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronDown } from 'lucide-react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useBrandColors } from '@/context/BrandingContext';

/** Height of the trigger bar (excluding safe-area inset). Used by _layout to offset screen content. */
export const TOP_BAR_HEIGHT = 52;

export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const brand = useBrandColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);

  const currentRoute = state.routes[state.index];
  const currentOptions = descriptors[currentRoute.key].options;
  const currentLabel =
    typeof currentOptions.tabBarLabel === 'string'
      ? currentOptions.tabBarLabel
      : currentOptions.title ?? currentRoute.name;
  const CurrentIcon = currentOptions.tabBarIcon;
  const currentBadge =
    (currentOptions as { tabBarBadgeCount?: number }).tabBarBadgeCount ?? 0;

  const navigate = useCallback(
    (routeName: string, routeKey: string) => {
      setOpen(false);
      const isFocused = state.routes[state.index].key === routeKey;
      const event = navigation.emit({ type: 'tabPress', target: routeKey, canPreventDefault: true });
      if (!isFocused && !event.defaultPrevented) navigation.navigate(routeName);
    },
    [navigation, state],
  );

  const menuTop = insets.top + TOP_BAR_HEIGHT;

  return (
    <>
      {/* Zero-height placeholder so React Navigation doesn't reserve bottom space */}
      <View style={{ height: 0 }} />

      {/* Absolute-positioned top trigger bar */}
      <View style={[styles.bar, { top: insets.top }]}>
        <TouchableOpacity
          style={styles.trigger}
          onPress={() => setOpen(v => !v)}
          accessibilityRole="button"
          accessibilityLabel="Open navigation menu"
          activeOpacity={0.7}
        >
          <View style={styles.triggerLeft}>
            {CurrentIcon?.({ color: brand.primary['600'], size: 20, focused: true })}
            <Text style={[styles.triggerLabel, { color: brand.primary['600'] }]}>{currentLabel}</Text>
            {currentBadge > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{currentBadge > 9 ? '9+' : currentBadge}</Text>
              </View>
            )}
          </View>
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <ChevronDown size={18} color={colors.neutral[400]} />
          </View>
        </TouchableOpacity>
      </View>

      {/* Dropdown menu */}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable style={[styles.menu, { top: menuTop }]} onPress={() => {}}>
            {state.routes.map((route, index) => {
              const { options } = descriptors[route.key];
              const label =
                typeof options.tabBarLabel === 'string'
                  ? options.tabBarLabel
                  : options.title ?? route.name;
              const Icon = options.tabBarIcon;
              const badgeCount =
                (options as { tabBarBadgeCount?: number }).tabBarBadgeCount ?? 0;
              const isFocused = state.index === index;

              return (
                <TouchableOpacity
                  key={route.key}
                  style={[styles.menuItem, isFocused && { backgroundColor: brand.primary['50'] }]}
                  onPress={() => navigate(route.name, route.key)}
                  accessibilityRole="menuitem"
                >
                  <View style={styles.iconWrap}>
                    {Icon?.({
                      color: isFocused ? brand.primary['600'] : colors.neutral[500],
                      size: 20,
                      focused: isFocused,
                    })}
                    {badgeCount > 0 && (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{badgeCount > 9 ? '9+' : badgeCount}</Text>
                      </View>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.menuItemLabel,
                      isFocused && { color: brand.primary['600'], fontWeight: fontWeight.semibold },
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: TOP_BAR_HEIGHT,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: colors.neutral[200],
    zIndex: 50,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  trigger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    height: '100%',
  },
  triggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  triggerLabel: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.semibold,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  menu: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
  },
  iconWrap: {
    position: 'relative',
    width: 24,
    alignItems: 'center',
  },
  menuItemLabel: {
    fontSize: fontSize.base,
    color: colors.neutral[700],
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: colors.danger[500],
    borderRadius: 9999,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
  },
});
