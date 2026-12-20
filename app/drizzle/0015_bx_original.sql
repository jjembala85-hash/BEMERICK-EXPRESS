-- BX Original (D-062): editors mark stories BX reported itself; counted in the newsroom, labelled for readers.
ALTER TABLE "article" ADD COLUMN "is_original" boolean DEFAULT false NOT NULL;
