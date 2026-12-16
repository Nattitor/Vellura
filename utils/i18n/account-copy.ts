import { normalizeOutputLanguage } from "./normalize-language";

const accountCopy = {
  Spanish: {
    deletionFailed: "No se pudo eliminar tu cuenta. No se ha confirmado ningún borrado. Inténtalo de nuevo o contacta con soporte.",
    notSignedIn: "Inicia sesión de nuevo para eliminar tu cuenta.",
  },
  English: {
    deletionFailed: "Your account could not be deleted. No deletion has been confirmed. Try again or contact support.",
    notSignedIn: "Sign in again to delete your account.",
  },
  French: {
    deletionFailed: "Votre compte n’a pas pu être supprimé. Aucune suppression n’a été confirmée. Réessayez ou contactez l’assistance.",
    notSignedIn: "Reconnectez-vous pour supprimer votre compte.",
  },
  Portuguese: {
    deletionFailed: "Não foi possível excluir sua conta. Nenhuma exclusão foi confirmada. Tente novamente ou entre em contato com o suporte.",
    notSignedIn: "Entre novamente para excluir sua conta.",
  },
};

export function getAccountCopy(language: unknown) {
  return accountCopy[normalizeOutputLanguage(language)];
}
