// Motivos de rechazo de Mercado Pago (status_detail) → texto para el cliente y etiqueta para el admin.
// Referencia: https://www.mercadopago.com.pe/developers/es/docs/checkout-api/response-handling/collection-results

const MOTIVOS = {
    checkout_expirado: {
        admin: 'No se pagó a tiempo (stock devuelto)',
        cliente: 'El plazo para pagar este pedido terminó. Vuelve a hacer tu pedido desde el carrito.'
    },
    cc_rejected_high_risk: {
        admin: 'Antifraude de Mercado Pago',
        cliente: 'Mercado Pago no aprobó el pago por seguridad. Intenta con otro medio de pago o desde el dispositivo que sueles usar para comprar online.'
    },
    cc_rejected_insufficient_amount: {
        admin: 'Fondos insuficientes',
        cliente: 'Tu medio de pago no tiene fondos suficientes. Intenta con otra tarjeta o medio de pago.'
    },
    cc_rejected_bad_filled_card_number: {
        admin: 'Número de tarjeta incorrecto',
        cliente: 'Revisa el número de tu tarjeta e intenta de nuevo.'
    },
    cc_rejected_bad_filled_date: {
        admin: 'Fecha de vencimiento incorrecta',
        cliente: 'Revisa la fecha de vencimiento de tu tarjeta e intenta de nuevo.'
    },
    cc_rejected_bad_filled_security_code: {
        admin: 'Código de seguridad incorrecto',
        cliente: 'Revisa el código de seguridad (CVV) de tu tarjeta e intenta de nuevo.'
    },
    cc_rejected_bad_filled_other: {
        admin: 'Datos de tarjeta incorrectos',
        cliente: 'Revisa los datos de tu tarjeta e intenta de nuevo.'
    },
    cc_rejected_call_for_authorize: {
        admin: 'El banco pide autorización',
        cliente: 'Tu banco necesita que autorices este pago. Llámalo para autorizarlo e intenta de nuevo.'
    },
    cc_rejected_card_disabled: {
        admin: 'Tarjeta no activada',
        cliente: 'Tu tarjeta no está activada para compras online. Actívala con tu banco o usa otro medio de pago.'
    },
    cc_rejected_duplicated_payment: {
        admin: 'Pago duplicado',
        cliente: 'Ya hiciste un pago por este mismo importe. Si necesitas volver a pagar, usa otro medio de pago.'
    },
    cc_rejected_max_attempts: {
        admin: 'Demasiados intentos',
        cliente: 'Alcanzaste el límite de intentos permitidos. Intenta con otro medio de pago.'
    },
    cc_rejected_blacklist: {
        admin: 'Medio de pago bloqueado',
        cliente: 'No pudimos procesar tu pago con este medio. Intenta con otro medio de pago.'
    },
    cc_rejected_card_error: {
        admin: 'Error de la tarjeta',
        cliente: 'No pudimos procesar tu pago. Intenta de nuevo o usa otro medio de pago.'
    },
    cc_rejected_other_reason: {
        admin: 'Rechazado por el banco',
        cliente: 'Tu banco no aprobó el pago. Intenta con otro medio de pago.'
    },
    cc_rejected_insufficient_data: {
        admin: 'Datos insuficientes',
        cliente: 'Faltan datos para procesar tu pago. Revisa la información e intenta de nuevo.'
    },
    rejected_by_bank: {
        admin: 'Rechazado por el banco',
        cliente: 'Tu banco no aprobó el pago. Intenta con otro medio de pago.'
    },
    rejected_insufficient_data: {
        admin: 'Datos insuficientes',
        cliente: 'Faltan datos para procesar tu pago. Revisa la información e intenta de nuevo.'
    },
    expired: {
        admin: 'Pago vencido',
        cliente: 'El plazo para completar el pago venció.'
    },
    by_collector: {
        admin: 'Cancelado por la tienda',
        cliente: 'El pago fue cancelado.'
    },
    by_payer: {
        admin: 'Cancelado por el cliente',
        cliente: 'El pago fue cancelado.'
    }
}

/** Texto para el cliente según el motivo del rechazo (null si no hay uno específico). */
export const mensajeRechazoCliente = (detalle) => MOTIVOS[detalle]?.cliente ?? null

/** Etiqueta corta para el panel de admin (si no se conoce, el código tal cual). */
export const etiquetaMotivoAdmin = (detalle) => (detalle ? MOTIVOS[detalle]?.admin ?? detalle : null)
