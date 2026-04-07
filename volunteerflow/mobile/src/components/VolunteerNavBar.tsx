// src/components/VolunteerNavBar.tsx
import React, { useState, useCallback, useRef } from 'react';
import { View, TouchableOpacity, Text, StyleSheet, Modal, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronDown,
  House, Calendar, CheckSquare, Clock, BookOpen,
  FileText, ClipboardList, MessageSquare, User,
} from 'lucide-react-native';
import { useNavigation, useNavigationState } from '@react-navigation/native';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { useBrandColors } from '@/context/BrandingContext';

export const NAV_BAR_HEIGHT = 52;

const ROUTES = [
  { name: 'dashboard',  label: 'Home',      Icon: House },
  { name: 'events',     label: 'Events',    Icon: Calendar },
  { name: 'my-events',  label: 'My Events', Icon: CheckSquare },
  { name: 'hours',      label: 'Hours',     Icon: Clock },
  { name: 'training',   label: 'Training',  Icon: BookOpen },
  { name: 'waivers',    label: 'Waivers',   Icon: FileText },
  { name: 'surveys',    label: 'Surveys',   Icon: ClipboardList },
  { name: 'chat',       label: 'Chat',      Icon: MessageSquare },
  { name: 'profile',    label: 'Profile',   Icon: User },
] as const;

interface Props {
  pendingWaivers?: number;
  pendingSurveys?: number;
}

export function VolunteerNavBar({ pendingWaivers = 0, pendingSurveys = 0 }: Props) {
  const brand = useBrandColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const activeRouteName = useNavigationState(
    s => s?.routes?.[s.index]?.name ?? 'dashboard',
  );
  const [open, setOpen] = useState(false);
  const [menuTop, setMenuTop] = useState(insets.top + NAV_BAR_HEIGHT);
  const barRef = useRef<View>(null);

  const handleBarLayout = useCallback(() => {
    barRef.current?.measureInWindow((_x, y, _w, height) => {
      setMenuTop(y + height);
    });
  }, []);

  const current = ROUTES.find(r => r.name === activeRouteName) ?? ROUTES[0];

  const badge = (name: string) => {
    if (name === 'waivers') return pendingWaivers;
    if (name === 'surveys') return pendingSurveys;
    return 0;
  };

  const navigate = useCallback(
    (name: string) => {
      setOpen(false);
      navigation.navigate(name as never);
    },
    [navigation],
  );

  const { Icon: ActiveIcon } = current;
  const currentBadge = badge(current.name);

  const headerBg = brand.header;
  const headerText = brand.headerText;

  return (
    <>
      {/* Trigger bar — uses portal theme colours to match the old screen header */}
      <View
        ref={barRef}
        onLayout={handleBarLayout}
        style={[styles.bar, { paddingTop: insets.top, backgroundColor: headerBg }, open && styles.barOpen]}
      >
        <TouchableOpacity
          style={styles.trigger}
          onPress={() => setOpen(v => !v)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Open navigation menu"
        >
          <View style={styles.left}>
            <ActiveIcon size={20} color={headerText} />
            <Text style={[styles.label, { color: headerText }]}>{current.label}</Text>
            {currentBadge > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{currentBadge > 9 ? '9+' : currentBadge}</Text>
              </View>
            )}
          </View>
          {/* Chevron flips when open */}
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <ChevronDown size={18} color={headerText} style={{ opacity: 0.7 }} />
          </View>
        </TouchableOpacity>
      </View>

      {/* Dropdown — transparent backdrop so it feels attached to the bar */}
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        {/* Tap-to-close backdrop — no dark overlay */}
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />

        {/* Menu panel slides in right below the header */}
        <View style={[styles.menu, { top: menuTop }]}>
          {ROUTES.map(route => {
            const isFocused = route.name === activeRouteName;
            const b = badge(route.name);
            const { Icon } = route;
            return (
              <TouchableOpacity
                key={route.name}
                style={[styles.menuItem, isFocused && { backgroundColor: brand.primary['50'] }]}
                onPress={() => navigate(route.name)}
                accessibilityRole="menuitem"
              >
                <View style={styles.iconWrap}>
                  <Icon
                    size={20}
                    color={isFocused ? brand.primary['600'] : colors.neutral[500]}
                  />
                  {b > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{b > 9 ? '9+' : b}</Text>
                    </View>
                  )}
                </View>
                <Text
                  style={[
                    styles.menuItemLabel,
                    isFocused && { color: brand.primary['600'], fontWeight: fontWeight.semibold },
                  ]}
                >
                  {route.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.12)',
  },
  barOpen: {
    borderBottomWidth: 0,
  },
  trigger: {
    height: NAV_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  label: {
    fontSize: fontSize.base,
    fontWeight: fontWeight.semibold,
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
  menu: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    // Shadow only on sides + bottom so there's no visible gap at the top join
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 6,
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
});
