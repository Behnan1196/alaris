import { localized, parseVideoUrl, tagLabel, type VideoSource } from '@alaris/shared';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useI18n } from '@/lib/i18n';
import { signedUrls } from '@/lib/media';
import { supabase } from '@/lib/supabase';

import { Panel } from './common';

type Info = {
  muscles: string[];
  equipment: string | null;
  steps: string[];
  benefits: string;
  video: VideoSource | null;
  link: string | null;
};

function LoopingVideo({ url }: { url: string }) {
  // Koçun videosu: döngüde ve sessiz oynar.
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={styles.video} contentFit="cover" nativeControls={false} />;
}

/** YouTube / Vimeo gömülü oynatıcı (sessiz, döngülü, satır içi). */
function EmbeddedVideo({ embedUrl }: { embedUrl: string }) {
  // YouTube, gömülü oynatıcıda bir https kaynak (Referer) bekliyor; bu yüzden iframe bir HTML içinde yüklenir.
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;height:100%}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${embedUrl}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></body></html>`;
  return (
    <View style={styles.video}>
      <WebView
        source={{ html, baseUrl: 'https://alaris.app' }}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        scrollEnabled={false}
        style={{ backgroundColor: '#000' }}
      />
    </View>
  );
}

/** Kütüphanedeki hareketin videosu, çalışan kasları ve "Nasıl yapılır" adımları. */
export function ExerciseMedia({ exerciseId }: { exerciseId?: string | null }) {
  const { t, locale } = useI18n();
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    if (!exerciseId) return;
    let alive = true;
    (async () => {
      const { data } = await supabase
        .from('exercises')
        .select('muscles, equipment, steps, steps_i18n, benefits_i18n, video_paths, video_url')
        .eq('id', exerciseId)
        .maybeSingle();
      if (!data || !alive) return;
      // Önce dış bağlantı (YouTube, Cloudflare Stream…); yoksa yüklenen dosya.
      const external = parseVideoUrl(data.video_url);
      const path = external ? undefined : (data.video_paths as Record<string, string> | null)?.front;
      const urls = path ? await signedUrls([path]) : new Map<string, string>();
      const uploaded = path ? urls.get(path) : undefined;
      if (alive)
        setInfo({
          muscles: data.muscles.map((m) => tagLabel('muscle', m, t)),
          equipment: data.equipment ? tagLabel('equipment', data.equipment, t) : null,
          steps: localized<string[]>(data.steps_i18n, locale, data.steps),
          benefits: localized<string>(data.benefits_i18n, locale, ''),
          video: external ?? (uploaded ? { kind: 'file', src: uploaded } : null),
          link: data.video_url ?? null,
        });
    })();
    return () => {
      alive = false;
    };
  }, [exerciseId, locale, t]);

  if (!info) return null;
  return (
    <View style={{ gap: Spacing.three }}>
      {info.video && (info.video.kind === 'youtube' || info.video.kind === 'vimeo') && (
        <EmbeddedVideo embedUrl={info.video.embedUrl} />
      )}
      {info.video && (info.video.kind === 'file' || info.video.kind === 'stream') && <LoopingVideo url={info.video.src} />}
      {info.link && info.video && (info.video.kind === 'youtube' || info.video.kind === 'vimeo') && (
        <Pressable onPress={() => Linking.openURL(info.link!)}>
          <ThemedText type="linkPrimary">{t('video.openExternal')}</ThemedText>
        </Pressable>
      )}
      {(info.muscles.length > 0 || info.equipment) && (
        <ThemedText type="small" themeColor="textSecondary">
          {[info.muscles.join(', '), info.equipment].filter(Boolean).join(' · ')}
        </ThemedText>
      )}
      {info.benefits ? (
        <ThemedText type="small" themeColor="textSecondary">
          {info.benefits}
        </ThemedText>
      ) : null}
      {info.steps.length > 0 && (
        <Panel>
          <ThemedText type="smallBold">{t('m.ex.howTo')}</ThemedText>
          {info.steps.map((s, i) => (
            <ThemedText key={i} type="small">
              {i + 1}. {s}
            </ThemedText>
          ))}
        </Panel>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: Spacing.three, overflow: 'hidden', backgroundColor: '#000' },
});
