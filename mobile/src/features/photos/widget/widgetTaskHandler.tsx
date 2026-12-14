import React from 'react';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { isSupabaseConfigured } from '../../../shared/lib/supabase';
import { fetchVisibleGeoPhotos } from '../services/photoService';
import { LagoPhotoWidget } from './LagoPhotoWidget';
import {
  buildWidgetSnapshot,
  LAGO_WIDGET_NAME,
  loadWidgetSnapshot,
  saveWidgetSnapshot,
} from './widgetStorage';

/**
 * Headless Android Widget Task Handler — runs when widget is added, resized,
 * periodically updated (every 30m), or when the user taps the ↻ button on Home Screen.
 */
export async function widgetTaskHandler(props: WidgetTaskHandlerProps): Promise<void> {
  if (props.widgetInfo.widgetName !== LAGO_WIDGET_NAME) return;

  if (props.widgetAction === 'WIDGET_DELETED') return;

  let snapshot = await loadWidgetSnapshot();

  // Pull newest Geo-Photo from Supabase on periodic update or manual ↻ click
  if (
    isSupabaseConfigured &&
    (props.widgetAction === 'WIDGET_UPDATE' ||
      props.widgetAction === 'WIDGET_ADDED' ||
      (props.widgetAction === 'WIDGET_CLICK' && props.clickAction === 'REFRESH_WIDGET'))
  ) {
    try {
      const photos = await fetchVisibleGeoPhotos();
      if (photos.length > 0) {
        snapshot = buildWidgetSnapshot(photos[0], null);
        await saveWidgetSnapshot(snapshot);
      }
    } catch {
      // Keep cached snapshot if offline
    }
  }

  props.renderWidget(
    <LagoPhotoWidget
      snapshot={snapshot}
      width={props.widgetInfo.width}
      height={props.widgetInfo.height}
    />
  );
}
