import React from 'react';
import {
  FlexWidget,
  ImageWidget,
  OverlapWidget,
  TextWidget,
} from 'react-native-android-widget';

export interface WidgetPhotoSnapshot {
  photoId: string;
  senderName: string;
  senderInitials: string;
  thumbUrl: string;
  distanceLabel: string;
  telemetryLabel: string;
  timeLabel: string;
}

interface LagoPhotoWidgetProps {
  snapshot: WidgetPhotoSnapshot | null;
  width?: number;
  height?: number;
}

export function LagoPhotoWidget({
  snapshot,
  width = 180,
  height = 180,
}: LagoPhotoWidgetProps) {
  const safeSide = Math.max(110, Math.round(Math.max(width, height)));
  const safeW = safeSide;
  const safeH = safeSide;

  if (!snapshot) {
    return (
      <FlexWidget
        clickAction="OPEN_APP"
        style={{
          height: 'match_parent',
          width: 'match_parent',
          backgroundColor: '#0A0F1C',
          borderRadius: 24,
          borderWidth: 1.5,
          borderColor: '#22D3EE',
          padding: 16,
          justifyContent: 'space-between',
        }}
      >
        <FlexWidget
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: 'match_parent',
          }}
        >
          <TextWidget
            text="⚡ LAGO"
            style={{
              fontSize: 13,
              fontWeight: 'bold',
              color: '#22D3EE',
            }}
          />
          <TextWidget
            text="↻"
            clickAction="REFRESH_WIDGET"
            style={{
              fontSize: 16,
              fontWeight: 'bold',
              color: '#94A3B8',
            }}
          />
        </FlexWidget>

        <FlexWidget>
          <TextWidget
            text="Chưa có Geo-Photo mới"
            style={{
              fontSize: 15,
              fontWeight: 'bold',
              color: '#F8FAFC',
            }}
          />
          <TextWidget
            text="Chạm vào đây để mở Lago và chụp khoảnh khắc đầu tiên!"
            style={{
              fontSize: 11,
              color: '#94A3B8',
              marginTop: 4,
            }}
          />
        </FlexWidget>
      </FlexWidget>
    );
  }

  const imageSource = snapshot.thumbUrl.startsWith('https://')
    ? (snapshot.thumbUrl as `https://${string}`)
    : snapshot.thumbUrl.startsWith('http://')
      ? (snapshot.thumbUrl as `http://${string}`)
      : null;

  return (
    <OverlapWidget
      clickAction="OPEN_APP"
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#06080D',
        borderRadius: 24,
      }}
    >
      {/* Full-bleed Geo-Photo Thumbnail */}
      {imageSource ? (
        <ImageWidget
          image={imageSource}
          imageWidth={safeW}
          imageHeight={safeH}
          resizeMode="cover"
          radius={24}
          style={{
            width: 'match_parent',
            height: 'match_parent',
          }}
        />
      ) : (
        <FlexWidget
          style={{
            width: 'match_parent',
            height: 'match_parent',
            backgroundColor: '#0D1322',
            borderRadius: 24,
          }}
        />
      )}

      {/* Top & Bottom Telemetry Overlay (tuned for crisp 2x2 square layout) */}
      <FlexWidget
        style={{
          height: 'match_parent',
          width: 'match_parent',
          justifyContent: 'space-between',
          padding: 8,
        }}
      >
        {/* Top Row: Compact Sender pill + Distance + Refresh */}
        <FlexWidget
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: 'match_parent',
          }}
        >
          <FlexWidget
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: '#CC080C14',
              borderRadius: 99,
              paddingHorizontal: 6,
              paddingVertical: 3,
            }}
          >
            <TextWidget
              text={snapshot.senderInitials}
              style={{
                fontSize: 9.5,
                fontWeight: 'bold',
                color: '#22D3EE',
                marginRight: 4,
              }}
            />
            <TextWidget
              text={snapshot.senderName}
              maxLines={1}
              style={{
                fontSize: 10,
                fontWeight: 'bold',
                color: '#F8FAFC',
              }}
            />
          </FlexWidget>

          <FlexWidget
            style={{
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <FlexWidget
              style={{
                backgroundColor: '#CC0B2A38',
                borderRadius: 99,
                paddingHorizontal: 6,
                paddingVertical: 2,
                marginRight: 3,
              }}
            >
              <TextWidget
                text={snapshot.distanceLabel}
                style={{
                  fontSize: 9.5,
                  fontWeight: 'bold',
                  color: '#CFFAFE',
                }}
              />
            </FlexWidget>

            <FlexWidget
              clickAction="REFRESH_WIDGET"
              style={{
                backgroundColor: '#CC080C14',
                borderRadius: 99,
                paddingHorizontal: 5,
                paddingVertical: 2,
              }}
            >
              <TextWidget
                text="↻"
                style={{
                  fontSize: 10,
                  fontWeight: 'bold',
                  color: '#E2E8F0',
                }}
              />
            </FlexWidget>
          </FlexWidget>
        </FlexWidget>

        {/* Bottom Row: Compact Telemetry Watermark + Time */}
        <FlexWidget
          style={{
            width: 'match_parent',
            backgroundColor: '#CC060910',
            borderRadius: 12,
            paddingHorizontal: 8,
            paddingVertical: 5,
          }}
        >
          <TextWidget
            text={snapshot.telemetryLabel}
            maxLines={1}
            style={{
              fontSize: 10,
              fontWeight: 'bold',
              color: '#FFFFFF',
            }}
          />
          <TextWidget
            text={`Lago · ${snapshot.timeLabel}`}
            maxLines={1}
            style={{
              fontSize: 8.5,
              color: '#94A3B8',
            }}
          />
        </FlexWidget>
      </FlexWidget>
    </OverlapWidget>
  );
}
