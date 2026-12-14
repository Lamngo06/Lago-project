import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { fetchGoogleMyMap } from '../services/myMapsService';
import {
  searchVietnamPlaces,
  type PlaceSearchResult,
  type RouteVehicleMode,
} from '../services/routeService';
import { colors, radius } from '../../../shared/theme/tokens';
import type { CustomMyMapData, MyMapPin } from '../../../shared/types/lago';

interface Props {
  visible: boolean;
  initialTab?: 'mymaps' | 'search';
  isConvoyHost: boolean;
  hasActiveConvoy: boolean;
  vehicleMode: RouteVehicleMode;
  activeMyMap: CustomMyMapData | null;
  isConvoyMyMap: boolean;
  onChangeVehicleMode: (mode: RouteVehicleMode) => void;
  onClose: () => void;
  onRouteToPlace: (place: PlaceSearchResult, mode: RouteVehicleMode) => void;
  onSetConvoyDestination?: (place: PlaceSearchResult) => void;
  onSyncSoloMyMap: (map: CustomMyMapData) => void;
  onSyncConvoyMyMap?: (map: CustomMyMapData) => Promise<void>;
  onClearMyMap: (target: 'solo' | 'convoy') => Promise<void> | void;
  onFocusPin?: (pin: MyMapPin) => void;
}

const QUICK_SUGGESTIONS: PlaceSearchResult[] = [
  { id: 'q1', name: 'Quảng trường Lâm Viên (Đà Lạt)', subtitle: 'TP. Đà Lạt, Lâm Đồng', lat: 11.9404, lng: 108.4453 },
  { id: 'q2', name: 'Biển Cần Giờ', subtitle: 'Huyện Cần Giờ, TP.HCM', lat: 10.4095, lng: 106.9577 },
  { id: 'q3', name: 'Bãi Sau Vũng Tàu', subtitle: 'TP. Vũng Tàu, Bà Rịa - Vũng Tàu', lat: 10.3372, lng: 107.0928 },
  { id: 'q4', name: 'Đèo Bảo Lộc', subtitle: 'Đạ Huoai, Lâm Đồng', lat: 11.4547, lng: 107.7219 },
];

export function RouteSearchModal({
  visible,
  initialTab = 'mymaps',
  isConvoyHost,
  hasActiveConvoy,
  vehicleMode,
  activeMyMap,
  isConvoyMyMap,
  onChangeVehicleMode,
  onClose,
  onRouteToPlace,
  onSetConvoyDestination,
  onSyncSoloMyMap,
  onSyncConvoyMyMap,
  onClearMyMap,
  onFocusPin,
}: Props) {
  const [tab, setTab] = useState<'mymaps' | 'search'>(initialTab);
  const [myMapLink, setMyMapLink] = useState('');
  const [syncingMap, setSyncingMap] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
      setMapError(null);
      setSearchError(null);
    }
  }, [visible, initialTab]);

  const handleSyncMyMap = async (forConvoy: boolean) => {
    setSyncingMap(true);
    setMapError(null);
    try {
      const parsed = await fetchGoogleMyMap(myMapLink);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (forConvoy && onSyncConvoyMyMap) {
        await onSyncConvoyMyMap(parsed);
      } else {
        onSyncSoloMyMap(parsed);
      }
      setMyMapLink('');
      onClose();
    } catch (e: unknown) {
      setMapError(e instanceof Error ? e.message : 'Không thể tải bản đồ Google My Maps.');
    } finally {
      setSyncingMap(false);
    }
  };

  const handleSearch = async () => {
    if (query.trim().length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const found = await searchVietnamPlaces(query);
      setResults(found);
      if (found.length === 0) {
        setSearchError(
          'Không tìm thấy địa điểm này. Thử gõ rõ tên quận/tỉnh (vd: "Đà Lạt", "Cầu Thủ Thiêm").'
        );
      }
    } catch {
      setSearchError('Không thể tìm địa điểm lúc này. Kiểm tra kết nối mạng.');
    } finally {
      setSearching(false);
    }
  };

  const displayList = results.length > 0 ? results : QUICK_SUGGESTIONS;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>🗺️ Bản đồ cung &amp; Dẫn đường</Text>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          {/* Top Tabs: Google My Maps Sync vs Quick Place Route */}
          <View style={styles.tabRow}>
            <Pressable
              style={[styles.tabBtn, tab === 'mymaps' && styles.tabBtnActive]}
              onPress={() => setTab('mymaps')}
            >
              <Text style={[styles.tabText, tab === 'mymaps' && styles.tabTextActive]}>
                🗺️ Đồng bộ My Maps
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tabBtn, tab === 'search' && styles.tabBtnActive]}
              onPress={() => setTab('search')}
            >
              <Text style={[styles.tabText, tab === 'search' && styles.tabTextActive]}>
                🧭 Tìm điểm đến
              </Text>
            </Pressable>
          </View>

          {/* ========== TAB 1: GOOGLE MY MAPS SYNC ========== */}
          {tab === 'mymaps' ? (
            <ScrollView style={{ maxHeight: 430 }} contentContainerStyle={{ gap: 12 }}>
              <View style={styles.guideBox}>
                <Text style={styles.guideTitle}>Cách đồng bộ cung đường đã vẽ (0 đồng):</Text>
                <Text style={styles.guideStep}>
                  1. Vẽ cung đường &amp; điểm dừng trên <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>Google My Maps</Text>.
                </Text>
                <Text style={styles.guideStep}>
                  2. Bấm <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>Chia sẻ → Bất kỳ ai có liên kết</Text>, copy link dán vào dưới đây.
                </Text>
                <Text style={styles.guideStep}>
                  3. Lago tự tải toàn bộ <Text style={{ color: '#FBBF24', fontWeight: '700' }}>đường chạy + điểm ghim</Text> lên nền Dark Map.
                </Text>
              </View>

              <TextInput
                style={styles.input}
                placeholder="Dán link Google My Maps (https://www.google.com/maps/d/...)"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                value={myMapLink}
                onChangeText={setMyMapLink}
              />

              {mapError ? <Text style={styles.errorText}>{mapError}</Text> : null}

              <View style={styles.syncActionsRow}>
                <Pressable
                  style={[styles.syncSoloBtn, syncingMap && { opacity: 0.6 }]}
                  disabled={syncingMap}
                  onPress={() => handleSyncMyMap(false)}
                >
                  {syncingMap ? (
                    <ActivityIndicator size="small" color={colors.bgApp} />
                  ) : (
                    <Text style={styles.syncSoloText}>🗺️ Tải lên máy tôi</Text>
                  )}
                </Pressable>

                {isConvoyHost && onSyncConvoyMyMap ? (
                  <Pressable
                    style={[styles.syncConvoyBtn, syncingMap && { opacity: 0.6 }]}
                    disabled={syncingMap}
                    onPress={() => handleSyncMyMap(true)}
                  >
                    <Text style={styles.syncConvoyText}>🏍️ Đồng bộ cả đoàn</Text>
                  </Pressable>
                ) : null}
              </View>

              {hasActiveConvoy && !isConvoyHost ? (
                <Text style={styles.hintNote}>
                  💡 Khi Trưởng đoàn đồng bộ My Maps vào phòng, cung đường sẽ tự hiện trên máy bạn.
                </Text>
              ) : null}

              {/* Active Loaded My Map Summary + Stops List */}
              {activeMyMap ? (
                <View style={styles.loadedCard}>
                  <View style={styles.loadedHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.loadedBadge}>
                        {isConvoyMyMap ? '🏍️ CUNG ĐƯỜNG CHUNG CỦA ĐOÀN' : '🗺️ MY MAPS ĐANG HIỂN THỊ'}
                      </Text>
                      <Text style={styles.loadedTitle} numberOfLines={2}>
                        {activeMyMap.title}
                      </Text>
                      <Text style={styles.loadedMeta}>
                        {activeMyMap.lines.length} tuyến đường · {activeMyMap.pins.length} điểm ghim
                      </Text>
                    </View>
                    {(!isConvoyMyMap || isConvoyHost) ? (
                      <Pressable
                        style={styles.clearMapBtn}
                        onPress={async () => {
                          await onClearMyMap(isConvoyMyMap ? 'convoy' : 'solo');
                        }}
                      >
                        <Text style={styles.clearMapText}>✕ Gỡ</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {activeMyMap.pins.length > 0 ? (
                    <View style={{ gap: 6, marginTop: 6 }}>
                      <Text style={styles.sectionLabel}>Các điểm ghim trong My Maps</Text>
                      {activeMyMap.pins.map((pin, idx) => (
                        <View key={pin.id} style={styles.pinRow}>
                          <View style={styles.pinLetterBadge}>
                            <Text style={styles.pinLetterText}>
                              {idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1)}
                            </Text>
                          </View>
                          <Pressable
                            style={{ flex: 1 }}
                            onPress={() => {
                              onFocusPin?.(pin);
                              onClose();
                            }}
                          >
                            <Text style={styles.pinName} numberOfLines={1}>
                              {pin.name}
                            </Text>
                            {pin.description ? (
                              <Text style={styles.pinDesc} numberOfLines={1}>
                                {pin.description}
                              </Text>
                            ) : null}
                          </Pressable>
                          <Pressable
                            style={styles.pinRouteBtn}
                            onPress={() => {
                              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                              onRouteToPlace(
                                {
                                  id: pin.id,
                                  name: pin.name,
                                  subtitle: pin.description || '',
                                  lat: pin.lat,
                                  lng: pin.lng,
                                },
                                vehicleMode
                              );
                              onClose();
                            }}
                          >
                            <Text style={styles.pinRouteText}>
                              {vehicleMode === 'car' ? '🚗 Đường' : '🏍️ Đường'}
                            </Text>
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>
          ) : (
            /* ========== TAB 2: QUICK PLACE SEARCH + VEHICLE MODE ========== */
            <View style={{ gap: 10 }}>
              {/* Vehicle Mode Switcher: Motorbike (avoids VN expressways) vs Car */}
              <View style={styles.vehicleRow}>
                <Pressable
                  style={[
                    styles.vehicleBtn,
                    vehicleMode === 'motorcycle' && styles.vehicleBtnMotoActive,
                  ]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    onChangeVehicleMode('motorcycle');
                  }}
                >
                  <Text
                    style={[
                      styles.vehicleTitle,
                      vehicleMode === 'motorcycle' && styles.vehicleTitleActive,
                    ]}
                  >
                    🏍️ Xe máy
                  </Text>
                  <Text style={styles.vehicleSub}>Tránh cao tốc &amp; thu phí</Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.vehicleBtn,
                    vehicleMode === 'car' && styles.vehicleBtnCarActive,
                  ]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    onChangeVehicleMode('car');
                  }}
                >
                  <Text
                    style={[
                      styles.vehicleTitle,
                      vehicleMode === 'car' && styles.vehicleTitleActive,
                    ]}
                  >
                    🚗 Ô tô
                  </Text>
                  <Text style={styles.vehicleSub}>Cho phép đi cao tốc</Text>
                </Pressable>
              </View>

              <View style={styles.searchRow}>
                <TextInput
                  style={styles.input}
                  placeholder="Tìm địa điểm VN (vd: Đà Lạt, Cần Giờ...)"
                  placeholderTextColor={colors.textMuted}
                  returnKeyType="search"
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={handleSearch}
                />
                <Pressable style={styles.searchBtn} onPress={handleSearch} disabled={searching}>
                  {searching ? (
                    <ActivityIndicator size="small" color={colors.bgApp} />
                  ) : (
                    <Text style={styles.searchBtnText}>Tìm</Text>
                  )}
                </Pressable>
              </View>

              {searchError ? <Text style={styles.errorText}>{searchError}</Text> : null}

              <Text style={styles.sectionLabel}>
                {results.length > 0 ? 'Kết quả tìm kiếm' : 'Điểm đến nhanh'}
              </Text>

              <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={{ gap: 8 }}>
                {displayList.map((place) => (
                  <View key={place.id} style={styles.placeCard}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.placeName} numberOfLines={1}>
                        {place.name}
                      </Text>
                      <Text style={styles.placeSub} numberOfLines={1}>
                        {place.subtitle || `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`}
                      </Text>
                    </View>

                    <View style={styles.actions}>
                      <Pressable
                        style={styles.routeBtn}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                          onRouteToPlace(place, vehicleMode);
                          onClose();
                        }}
                      >
                        <Text style={styles.routeBtnText}>
                          {vehicleMode === 'car' ? '🚗 Dò đường ô tô' : '🏍️ Dò đường xe máy'}
                        </Text>
                      </Pressable>

                      {isConvoyHost && onSetConvoyDestination ? (
                        <Pressable
                          style={styles.meetupBtn}
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                            onSetConvoyDestination(place);
                            onClose();
                          }}
                        >
                          <Text style={styles.meetupBtnText}>📍 Tập kết</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '800',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: colors.textSecondary,
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: colors.bgCard,
    borderRadius: radius.pill,
    padding: 3,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: 'rgba(251, 191, 36, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.6)',
  },
  tabText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  tabTextActive: {
    color: '#FBBF24',
    fontWeight: '800',
  },
  guideBox: {
    backgroundColor: 'rgba(251, 191, 36, 0.08)',
    borderColor: 'rgba(251, 191, 36, 0.3)',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    gap: 4,
  },
  guideTitle: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 2,
  },
  guideStep: {
    color: colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
  },
  syncActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  syncSoloBtn: {
    flex: 1,
    backgroundColor: '#FBBF24',
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  syncSoloText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 13,
  },
  syncConvoyBtn: {
    flex: 1,
    backgroundColor: colors.orange,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  syncConvoyText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  hintNote: {
    color: colors.textMuted,
    fontSize: 11.5,
  },
  loadedCard: {
    backgroundColor: colors.bgCard,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
  },
  loadedHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  loadedBadge: {
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  loadedTitle: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '800',
    marginTop: 2,
  },
  loadedMeta: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  clearMapBtn: {
    backgroundColor: 'rgba(255, 46, 84, 0.16)',
    borderColor: 'rgba(255, 46, 84, 0.45)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  clearMapText: {
    color: '#FF7A92',
    fontSize: 11,
    fontWeight: '800',
  },
  pinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  pinLetterBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FBBF24',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinLetterText: {
    color: '#06080D',
    fontSize: 11.5,
    fontWeight: '900',
  },
  pinName: {
    color: colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  pinDesc: {
    color: colors.textMuted,
    fontSize: 11,
  },
  pinRouteBtn: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderColor: colors.emerald,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pinRouteText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '800',
  },
  vehicleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  vehicleBtn: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 2,
  },
  vehicleBtnMotoActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderColor: colors.emerald,
  },
  vehicleBtnCarActive: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderColor: '#38BDF8',
  },
  vehicleTitle: {
    color: colors.textSecondary,
    fontSize: 13.5,
    fontWeight: '800',
  },
  vehicleTitleActive: {
    color: colors.textPrimary,
  },
  vehicleSub: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontSize: 13,
    flexShrink: 1,
  },
  searchBtn: {
    backgroundColor: colors.cyan,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  searchBtnText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 13.5,
  },
  errorText: {
    color: colors.orange,
    fontSize: 12,
    fontWeight: '600',
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  placeCard: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
  },
  placeName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  placeSub: {
    color: colors.textSecondary,
    fontSize: 11.5,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  routeBtn: {
    flex: 1,
    backgroundColor: colors.emerald,
    borderRadius: radius.sm,
    paddingVertical: 8,
    alignItems: 'center',
  },
  routeBtnText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 12.5,
  },
  meetupBtn: {
    flex: 1,
    backgroundColor: 'rgba(255, 107, 44, 0.18)',
    borderColor: colors.orange,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingVertical: 8,
    alignItems: 'center',
  },
  meetupBtnText: {
    color: colors.orange,
    fontWeight: '800',
    fontSize: 12.5,
  },
});
