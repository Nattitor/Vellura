import { normalizeOutputLanguage } from "./normalize-language";

const accountCopy = {
  Spanish: {
    deletionFailed: "No se pudo eliminar tu cuenta. No se ha confirmado ningún borrado. Inténtalo de nuevo o contacta con soporte.",
    notSignedIn: "Inicia sesión de nuevo para eliminar tu cuenta.",
    recoveryTitle: "Elige tu nueva contraseña",
    recoveryDesc: "Tu enlace de recuperación se validó correctamente. Define una nueva contraseña abajo para completar el restablecimiento.",
  },
  English: {
    deletionFailed: "Your account could not be deleted. No deletion has been confirmed. Try again or contact support.",
    notSignedIn: "Sign in again to delete your account.",
    recoveryTitle: "Choose your new password",
    recoveryDesc: "Your recovery link has been verified. Set a new password below to finish resetting your account.",
  },
  French: {
    deletionFailed: "Votre compte n’a pas pu être supprimé. Aucune suppression n’a été confirmée. Réessayez ou contactez l’assistance.",
    notSignedIn: "Reconnectez-vous pour supprimer votre compte.",
    recoveryTitle: "Choisissez votre nouveau mot de passe",
    recoveryDesc: "Votre lien de récupération est validé. Définissez un nouveau mot de passe ci-dessous pour terminer la réinitialisation.",
  },
  Portuguese: {
    deletionFailed: "Não foi possível excluir sua conta. Nenhuma exclusão foi confirmada. Tente novamente ou entre em contato com o suporte.",
    notSignedIn: "Entre novamente para excluir sua conta.",
    recoveryTitle: "Escolha sua nova senha",
    recoveryDesc: "Seu link de recuperação foi verificado. Defina uma nova senha abaixo para concluir a redefinição.",
  },
};

export function getAccountCopy(language: unknown) {
  return accountCopy[normalizeOutputLanguage(language)];
}
