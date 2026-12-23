import { z } from "zod";
import {
  AddBacklinkCartItemsResponseSchema,
  BacklinkCartItemRefSchema,
  BacklinkCartItemRequestSchema,
  BacklinkCartItemSchema,
  BacklinkCartSchema,
  CitedDomainSchema,
  PlacementOfferSchema,
  SponsoredOfferSchema,
  type AddBacklinkCartItemsResult,
  type BacklinkCart,
  type CitedDomain,
} from "../schemas/prompteye.js";

const SUPPLIER_FIELD = { provider: true } as const;

export const PublicBacklinkCartItemRequestSchema = BacklinkCartItemRequestSchema.omit(SUPPLIER_FIELD);

export const PublicBacklinkCartSchema = BacklinkCartSchema.extend({
  items: z
    .array(BacklinkCartItemSchema.omit(SUPPLIER_FIELD))
    .describe(BacklinkCartSchema.shape.items.description!),
});

export const PublicAddBacklinkCartItemsResponseSchema = AddBacklinkCartItemsResponseSchema.extend({
  data: PublicBacklinkCartSchema,
  rejected: z
    .array(BacklinkCartItemRefSchema.omit(SUPPLIER_FIELD))
    .describe(AddBacklinkCartItemsResponseSchema.shape.rejected.description!),
});

export const PublicCitedDomainSchema = CitedDomainSchema.extend({
  offer: SponsoredOfferSchema.extend({
    offers: z
      .array(PlacementOfferSchema.omit(SUPPLIER_FIELD))
      .optional()
      .describe(SponsoredOfferSchema.shape.offers.description!),
  })
    .optional()
    .describe(CitedDomainSchema.shape.offer.description!),
});

const withoutSupplier = <Line extends { provider?: string }>({ provider: _provider, ...line }: Line) => line;

export const toPublicBacklinkCart = (cart: BacklinkCart) => ({ ...cart, items: cart.items.map(withoutSupplier) });

export const toPublicAddBacklinkCartItemsResult = (result: AddBacklinkCartItemsResult) => ({
  ...result,
  data: toPublicBacklinkCart(result.data),
  rejected: result.rejected.map(withoutSupplier),
});

export const toPublicCitedDomain = ({ offer, ...domain }: CitedDomain) => {
  if (!offer) return domain;
  return { ...domain, offer: { ...offer, offers: offer.offers?.map(withoutSupplier) } };
};
