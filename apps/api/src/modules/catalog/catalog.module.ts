import { Module } from '@nestjs/common';
import { PagesController } from '../pages/pages.controller.js';
import { SearchController } from '../search/search.controller.js';
import { PlatformModule } from '../settings/platform.module.js';
import { MediaController } from '../storage/media.controller.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogRepository } from './catalog.repository.js';

/** Catalog read side: products, categories, pages, search index, public media delivery. */
@Module({
  imports: [PlatformModule],
  providers: [CatalogRepository],
  controllers: [CatalogController, PagesController, SearchController, MediaController],
  exports: [CatalogRepository],
})
export class CatalogModule {}
