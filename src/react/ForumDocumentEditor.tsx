import { useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import {
  createForumDocumentEditor,
  type ForumEditorController,
  type ForumEditorOptions,
} from '../engine';
import { defaultTranslate } from '../i18n';

export interface ForumDocumentEditorProps extends ForumEditorOptions {
  /** Recebe o controlador do editor (getValue, setValue, insertCode…). */
  ref?: Ref<ForumEditorController> | undefined;
  /** Classe do elemento que recebe o editor. */
  className?: string | undefined;
}

/**
 * Componente React do editor. O editor é criado uma vez, quando o componente entra na
 * tela, e removido quando sai. As funções recebidas (onChange, onRequestCode…) podem
 * mudar a cada renderização: o editor sempre chama a mais recente. As demais opções
 * (id, initialValue, maxMedia, textColors…) valem só na criação; para trocar o texto
 * depois, use `ref.current.setValue`.
 */
export function ForumDocumentEditor({ ref, className, ...options }: ForumDocumentEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const latest = useRef(options);
  const controllerRef = useRef<ForumEditorController | null>(null);

  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const initial = latest.current;
    const controller = createForumDocumentEditor(host, {
      id: initial.id,
      ariaLabel: initial.ariaLabel,
      placeholder: initial.placeholder,
      lang: initial.lang,
      initialValue: initial.initialValue,
      maxMedia: initial.maxMedia,
      textColors: initial.textColors,
      mediaUrl: initial.mediaUrl,
      translate: initial.translate
        ? (text, params) => (latest.current.translate ?? defaultTranslate)(text, params)
        : undefined,
      onChange: (serialized, stats) => latest.current.onChange(serialized, stats),
      onRequestCode: initial.onRequestCode
        ? (seed, existing) => latest.current.onRequestCode?.(seed, existing)
        : undefined,
      onRequestEmoji: initial.onRequestEmoji ? (button) => latest.current.onRequestEmoji?.(button) : undefined,
      onPrepareMedia: initial.onPrepareMedia
        ? (url, signal) => {
            const prepare = latest.current.onPrepareMedia;
            return prepare ? prepare(url, signal) : Promise.reject(new Error('Adicionar mídia indisponível.'));
          }
        : undefined,
      onAnnotatedImage: initial.onAnnotatedImage
        ? (blob) => {
            const save = latest.current.onAnnotatedImage;
            return save ? save(blob) : Promise.reject(new Error('Marcação indisponível.'));
          }
        : undefined,
    });
    controllerRef.current = controller;
    return () => {
      controllerRef.current = null;
      controller.destroy();
    };
  }, []);

  // O ref recebe um objeto fixo que repassa as chamadas ao editor atual (no modo
  // estrito do React o editor é criado, destruído e criado de novo).
  const handle = useMemo<ForumEditorController>(() => {
    const current = () => {
      const controller = controllerRef.current;
      if (!controller) throw new Error('O editor ainda não está na tela.');
      return controller;
    };
    return {
      get editor() {
        return current().editor;
      },
      get emojiButton() {
        return controllerRef.current?.emojiButton ?? null;
      },
      getValue: () => current().getValue(),
      setValue: (serialized) => current().setValue(serialized),
      getStats: () => current().getStats(),
      focus: () => controllerRef.current?.focus(),
      insertCode: (markdown) => current().insertCode(markdown),
      cancelCode: () => controllerRef.current?.cancelCode(),
      insertLink: (url, text) => current().insertLink(url, text),
      changedExternally: () => controllerRef.current?.changedExternally(),
      saved: () => controllerRef.current?.saved() ?? null,
      destroy: () => controllerRef.current?.destroy(),
    };
  }, []);
  useImperativeHandle(ref, () => handle, [handle]);

  return <div ref={hostRef} className={className} />;
}
