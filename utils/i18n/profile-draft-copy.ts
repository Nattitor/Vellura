const copy = {
  English: {
    restored: "Draft restored — not saved to your account.", local: "Unsaved changes — kept in this tab for this session.", unavailable: "This browser could not protect your draft. Save it before leaving.", discard: "Discard changes", replace: "Replace the text currently in the editor with this file? Your saved CV will not change until you save.", imported: "File imported as a draft. Review it, then save your CV.", saveError: "Could not save your CV. Your draft is still here; try again.", invalidImport: "The file returned no usable CV text, or exceeds 60,000 characters. Your draft has not changed.", preview: "Preview: changes stay in this tab and are not sent to your account.", loading: "Checking for a local draft…",
  },
  Spanish: {
    restored: "Borrador restaurado: aún no está guardado en tu cuenta.", local: "Cambios sin guardar: conservados en esta pestaña durante esta sesión.", unavailable: "El navegador no pudo proteger tu borrador. Guárdalo antes de salir.", discard: "Descartar cambios", replace: "¿Sustituir el texto del editor por este archivo? Tu CV guardado no cambiará hasta que guardes.", imported: "Archivo importado como borrador. Revísalo y guarda tu CV.", saveError: "No se pudo guardar tu CV. Tu borrador sigue aquí; inténtalo de nuevo.", invalidImport: "El archivo no devolvió texto de CV válido o supera los 60.000 caracteres. Tu borrador no cambió.", preview: "Vista previa: los cambios quedan en esta pestaña y no se envían a tu cuenta.", loading: "Buscando un borrador local…",
  },
  French: {
    restored: "Brouillon restauré — pas encore enregistré dans votre compte.", local: "Modifications non enregistrées — conservées dans cet onglet pour cette session.", unavailable: "Le navigateur n’a pas pu protéger votre brouillon. Enregistrez-le avant de quitter.", discard: "Abandonner les modifications", replace: "Remplacer le texte de l’éditeur par ce fichier ? Votre CV enregistré ne changera qu’après enregistrement.", imported: "Fichier importé comme brouillon. Vérifiez-le, puis enregistrez votre CV.", saveError: "Impossible d’enregistrer votre CV. Votre brouillon est conservé ici ; réessayez.", invalidImport: "Le fichier ne contient pas de texte de CV valide ou dépasse 60 000 caractères. Votre brouillon est inchangé.", preview: "Aperçu : les modifications restent dans cet onglet et ne sont pas envoyées à votre compte.", loading: "Recherche d’un brouillon local…",
  },
  Portuguese: {
    restored: "Rascunho restaurado — ainda não salvo na sua conta.", local: "Alterações não salvas — mantidas nesta aba durante esta sessão.", unavailable: "O navegador não conseguiu proteger seu rascunho. Salve antes de sair.", discard: "Descartar alterações", replace: "Substituir o texto do editor por este arquivo? Seu CV salvo só mudará quando você salvar.", imported: "Arquivo importado como rascunho. Revise e salve seu CV.", saveError: "Não foi possível salvar seu CV. Seu rascunho continua aqui; tente novamente.", invalidImport: "O arquivo não retornou texto de CV válido ou excede 60.000 caracteres. Seu rascunho não mudou.", preview: "Prévia: as alterações ficam nesta aba e não são enviadas à sua conta.", loading: "Buscando um rascunho local…",
  },
} as const;

export function getProfileDraftCopy(language: string) {
  return copy[language as keyof typeof copy] || copy.English;
}
