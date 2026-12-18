<script
  setup
  lang="ts"
  generic="Document extends TiptapDocument | TiptapManagedDocument"
>
import {
  type TiptapDocument,
  type TiptapManagedDocument,
  tiptapDocumentSchema,
  tiptapManagedDocumentSchema,
} from '@dosvit/contracts/rich-text'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import type { JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { ref, watch } from 'vue'

import {
  parseManagedTiptapEditorDocument,
  parseTiptapEditorDocument,
} from './editor-document'
import { ManagedImage } from './managed-image-extension'
import {
  ManagedTable,
  ManagedTableCell,
  ManagedTableHeader,
  ManagedTableRow,
} from './managed-table-extensions'

const props = withDefaults(
  defineProps<{
    modelValue: Document
    managedImages?: boolean
    uploadImage?: (file: File) => Promise<ReadyStoredObject>
    ariaLabel?: string
    disabled?: boolean
  }>(),
  {
    ariaLabel: 'Редактор форматованого тексту',
    disabled: false,
    managedImages: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: Document]
}>()

const selectedImageFile = ref<File | null>(null)
const imageAlt = ref('')
const imageError = ref('')
const uploadingImage = ref(false)

// The contract is a strict subset of Tiptap's JSONContent. Cloning removes
// readonly boundary annotations without sharing mutable editor state. JSON
// serialization also unwraps Vue's reactive proxy, which structuredClone
// cannot clone directly.
const toEditorContent = (document: Document): JSONContent => {
  const schema = props.managedImages
    ? tiptapManagedDocumentSchema
    : tiptapDocumentSchema
  return schema.parse(JSON.parse(JSON.stringify(document))) as JSONContent
}

const parseEditorDocument = (document: unknown): Document =>
  (props.managedImages
    ? parseManagedTiptapEditorDocument(document)
    : parseTiptapEditorDocument(document)) as Document

const editor = useEditor({
  content: toEditorContent(props.modelValue),
  editable: !props.disabled,
  editorProps: {
    attributes: {
      'aria-label': props.ariaLabel,
      'aria-multiline': 'true',
      role: 'textbox',
    },
  },
  extensions: [
    StarterKit.configure({
      heading: {
        levels: [2, 3],
      },
      codeBlock: false,
    }),
    ...(props.managedImages
      ? [
          ManagedImage,
          ManagedTable,
          ManagedTableRow,
          ManagedTableCell,
          ManagedTableHeader,
        ]
      : []),
  ],
  onUpdate: ({ editor: currentEditor }) => {
    try {
      emit('update:modelValue', parseEditorDocument(currentEditor.getJSON()))
    } catch {
      // The editor never emits unsupported content into the strict contract.
    }
  },
})

watch(
  () => props.disabled,
  (disabled) => editor.value?.setEditable(!disabled),
)

watch(
  () => props.modelValue,
  (value) => {
    const current = editor.value?.getJSON()
    if (current) {
      try {
        if (
          JSON.stringify(parseEditorDocument(current)) === JSON.stringify(value)
        ) {
          return
        }
      } catch {
        // Replace invalid editor state with the valid external document.
      }
    }
    editor.value?.commands.setContent(toEditorContent(value), {
      emitUpdate: false,
    })
  },
  { deep: true },
)

const resetImageDraft = (): void => {
  selectedImageFile.value = null
  imageAlt.value = ''
  imageError.value = ''
}

const selectImage = (event: Event): void => {
  const input = event.target as unknown as {
    readonly files?: { readonly 0?: File } | null
    value: string
  }
  const file = input.files?.[0] ?? null
  input.value = ''
  imageError.value = ''
  if (!file) return
  if (!file.type.startsWith('image/')) {
    imageError.value = 'Оберіть файл зображення.'
    return
  }
  selectedImageFile.value = file
  imageAlt.value = file.name.replace(/\.[^.]+$/u, '').slice(0, 300)
}

const insertSelectedImage = async (): Promise<void> => {
  const file = selectedImageFile.value
  const alt = imageAlt.value.trim()
  if (!file || !props.uploadImage) return
  if (!alt) {
    imageError.value = 'Опишіть зображення для людей, які його не бачать.'
    return
  }

  uploadingImage.value = true
  imageError.value = ''
  try {
    const object = await props.uploadImage(file)
    if (!object.mediaType.startsWith('image/')) {
      throw new Error('The uploaded object is not an image.')
    }
    const inserted = editor.value
      ?.chain()
      .focus()
      .insertContent({
        type: 'managedImage',
        attrs: { objectId: object.id, alt },
      })
      .run()
    if (!inserted) throw new Error('The editor rejected the managed image.')
    resetImageDraft()
  } catch {
    imageError.value =
      'Зображення не додано. Перевірте формат, розмір до 10 МБ і спробуйте ще раз.'
  } finally {
    uploadingImage.value = false
  }
}
</script>

<template>
  <div class="rich-editor">
    <div class="rich-editor__toolbar" aria-label="Форматування тексту">
      <button
        type="button"
        :class="{ active: editor?.isActive('bold') }"
        aria-label="Напівжирний"
        :disabled="disabled"
        @click="editor?.chain().focus().toggleBold().run()"
      >
        <strong>Ж</strong>
      </button>
      <button
        type="button"
        :class="{ active: editor?.isActive('italic') }"
        aria-label="Курсив"
        :disabled="disabled"
        @click="editor?.chain().focus().toggleItalic().run()"
      >
        <em>К</em>
      </button>
      <button
        type="button"
        :class="{ active: editor?.isActive('heading', { level: 2 }) }"
        aria-label="Заголовок другого рівня"
        :disabled="disabled"
        @click="editor?.chain().focus().toggleHeading({ level: 2 }).run()"
      >
        H2
      </button>
      <button
        type="button"
        :class="{ active: editor?.isActive('heading', { level: 3 }) }"
        aria-label="Заголовок третього рівня"
        :disabled="disabled"
        @click="editor?.chain().focus().toggleHeading({ level: 3 }).run()"
      >
        H3
      </button>
      <button
        type="button"
        :class="{ active: editor?.isActive('bulletList') }"
        aria-label="Маркований список"
        :disabled="disabled"
        @click="editor?.chain().focus().toggleBulletList().run()"
      >
        • Список
      </button>
      <button
        type="button"
        :class="{ active: editor?.isActive('orderedList') }"
        aria-label="Нумерований список"
        :disabled="disabled"
        @click="editor?.chain().focus().toggleOrderedList().run()"
      >
        1. Список
      </button>
      <button
        type="button"
        :class="{ active: editor?.isActive('blockquote') }"
        aria-label="Цитата"
        :disabled="disabled"
        @click="editor?.chain().focus().toggleBlockquote().run()"
      >
        “ Цитата
      </button>
      <button
        type="button"
        aria-label="Скасувати останню зміну"
        :disabled="disabled || !editor?.can().undo()"
        @click="editor?.chain().focus().undo().run()"
      >
        ↶
      </button>
      <button
        type="button"
        aria-label="Повторити останню зміну"
        :disabled="disabled || !editor?.can().redo()"
        @click="editor?.chain().focus().redo().run()"
      >
        ↷
      </button>
      <label
        v-if="managedImages && uploadImage"
        class="rich-editor__image-picker"
      >
        <span>+ Зображення</span>
        <input
          type="file"
          accept="image/avif,image/gif,image/jpeg,image/png,image/webp"
          :disabled="disabled || uploadingImage"
          @change="selectImage"
        />
      </label>
    </div>

    <div
      v-if="selectedImageFile && managedImages && uploadImage"
      class="rich-editor__image-panel"
    >
      <p>
        <strong>{{ selectedImageFile.name }}</strong>
        <span>Зображення зберігається лише після натискання «Додати».</span>
      </p>
      <label>
        <span>Текстовий опис зображення *</span>
        <input
          v-model="imageAlt"
          type="text"
          required
          maxlength="300"
          :disabled="disabled || uploadingImage"
        />
      </label>
      <div>
        <button
          type="button"
          :disabled="disabled || uploadingImage"
          @click="insertSelectedImage"
        >
          {{ uploadingImage ? 'Додаємо…' : 'Додати до тексту' }}
        </button>
        <button
          type="button"
          :disabled="disabled || uploadingImage"
          @click="resetImageDraft"
        >
          Скасувати
        </button>
      </div>
      <p v-if="imageError" class="rich-editor__image-error" role="alert">
        {{ imageError }}
      </p>
    </div>

    <EditorContent
      v-if="editor"
      :editor="editor"
      class="rich-editor__content"
    />
  </div>
</template>

<style scoped>
.rich-editor {
  overflow: hidden;
  background: white;
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-md);
}

.rich-editor__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--dv-space-1);
  padding: var(--dv-space-2);
  background: var(--dv-surface-sunken);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
}

.rich-editor__toolbar button {
  min-height: 34px;
  padding: var(--dv-space-1) var(--dv-space-2);
  color: var(--dv-text);
  background: white;
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  font: inherit;
  font-size: var(--dv-text-xs);
  cursor: pointer;
}

.rich-editor__toolbar button:hover:not(:disabled),
.rich-editor__toolbar button.active {
  color: white;
  background: var(--dv-surface-inverse);
  border-color: var(--dv-text);
}

.rich-editor__toolbar button:disabled {
  cursor: not-allowed;
  opacity: 0.42;
}

.rich-editor__image-picker {
  position: relative;
  display: inline-flex;
  min-height: 34px;
  align-items: center;
  padding: var(--dv-space-1) var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border);
  border-radius: var(--dv-radius-xs);
  color: var(--dv-text);
  background: white;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.rich-editor__image-picker:focus-within {
  outline: 3px solid var(--dv-focus);
  outline-offset: 2px;
}

.rich-editor__image-picker input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}

.rich-editor__image-panel {
  display: grid;
  grid-template-columns: minmax(0, 0.8fr) minmax(14rem, 1.2fr) auto;
  gap: var(--dv-space-3);
  align-items: end;
  padding: var(--dv-space-3);
  border-bottom: var(--dv-border-width) solid var(--dv-border);
  background: var(--dv-warning-soft);
}

.rich-editor__image-panel p,
.rich-editor__image-panel label {
  display: grid;
  gap: var(--dv-space-1);
  margin: 0;
}

.rich-editor__image-panel p span,
.rich-editor__image-panel label span {
  color: var(--dv-text-subtle);
  font-size: var(--dv-text-xs);
}

.rich-editor__image-panel input {
  min-height: 36px;
  padding: var(--dv-space-1) var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-border-strong);
  background: white;
  font: inherit;
}

.rich-editor__image-panel > div {
  display: flex;
  gap: var(--dv-space-1);
}

.rich-editor__image-panel button {
  min-height: 36px;
  padding: var(--dv-space-2) var(--dv-space-2);
  border: var(--dv-border-width) solid var(--dv-text);
  color: white;
  background: var(--dv-surface-inverse);
  font: inherit;
  font-size: var(--dv-text-xs);
  font-weight: var(--dv-weight-bold);
  cursor: pointer;
}

.rich-editor__image-panel button + button {
  color: var(--dv-text);
  background: white;
}

.rich-editor__image-panel button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.rich-editor__image-panel .rich-editor__image-error {
  grid-column: 1 / -1;
  color: var(--dv-text);
  font-size: var(--dv-text-xs);
}

.rich-editor__content :deep(.tiptap) {
  min-height: 320px;
  padding: var(--dv-space-6);
  color: var(--dv-text);
  font-size: var(--dv-text-md);
  line-height: var(--dv-leading-relaxed);
  outline: 0;
}

.rich-editor__content :deep(.tiptap:focus) {
  box-shadow: inset 0 0 0 var(--dv-focus-width) var(--dv-focus);
}

@media (max-width: 760px) {
  .rich-editor__image-panel {
    grid-template-columns: 1fr;
    align-items: stretch;
  }
}

.rich-editor__content :deep(p:first-child),
.rich-editor__content :deep(h2:first-child),
.rich-editor__content :deep(h3:first-child) {
  margin-top: 0;
}

.rich-editor__content :deep(blockquote) {
  padding-left: var(--dv-space-4);
  border-left: 4px solid var(--dv-warning);
  color: var(--dv-text-muted);
}

.rich-editor__content :deep(figure[data-managed-image-object-id]) {
  display: grid;
  min-height: 120px;
  margin: var(--dv-space-6) 0;
  place-items: center;
  color: var(--dv-text-muted);
  background: var(--dv-surface-sunken);
  border: 1px dashed var(--dv-border);
}

.rich-editor__content :deep(table) {
  width: 100%;
  margin: var(--dv-space-6) 0;
  border-collapse: collapse;
  table-layout: fixed;
}

.rich-editor__content :deep(th),
.rich-editor__content :deep(td) {
  min-width: 8rem;
  padding: var(--dv-space-2) var(--dv-space-3);
  border: var(--dv-border-width) solid var(--dv-border);
  vertical-align: top;
}

.rich-editor__content :deep(th) {
  background: var(--dv-surface-sunken);
  font-weight: var(--dv-weight-bold);
  text-align: left;
}
</style>
